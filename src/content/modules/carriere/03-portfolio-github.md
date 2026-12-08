---
title: "Un portfolio GitHub qui convainc"
description: "Profil README, dépôts épinglés, documentation de projet, schémas d'architecture et ADR : ce que regardent vraiment recruteurs et tech leads, et comment apprendre en public sans tricher."
track: carriere
order: 3
kind: lesson
level: intermediaire
duration: 30
objectives:
  - "Rédiger un profil README qui présente ton positionnement en dix secondes"
  - "Choisir et épingler les dépôts qui prouvent tes compétences"
  - "Documenter un projet avec un README, un schéma d'architecture et des ADR"
  - "Mettre en place une routine d'apprentissage en public honnête et durable"
prerequisites:
  - demarrer/04-lab-poste-de-travail
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "GitHub Docs — Managing your profile README"
    url: "https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/customizing-your-profile/managing-your-profile-readme"
  - title: "GitHub Docs — Pinning items to your profile"
    url: "https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/customizing-your-profile/pinning-items-to-your-profile"
  - title: "Architecture Decision Records (adr.github.io)"
    url: "https://adr.github.io/"
videos:
  - title: "Créer un bon profil GitHub (recherche)"
    url: "https://www.youtube.com/results?search_query=profil+github+readme+portfolio+d%C3%A9veloppeur"
    lang: fr
  - title: "DevOps portfolio projects (search)"
    url: "https://www.youtube.com/results?search_query=devops+portfolio+projects+github"
    lang: en
quiz:
  - q: "Un tech lead ouvre ton dépôt épinglé. Que regarde-t-il en premier, en général ?"
    options: ["Le nombre d'étoiles", "Le README : problème, architecture, comment lancer, choix techniques", "La couleur du graphe de contributions", "La licence"]
    answer: 1
    explain: "Il a quelques minutes. Le README doit lui dire ce que fait le projet, comment il est construit, comment le lancer et pourquoi tu as fait tes choix."
  - q: "À quoi sert un ADR (Architecture Decision Record) dans un projet de portfolio ?"
    options: ["À remplacer les tests", "À garder la trace d'une décision, de son contexte, des options écartées et de ses conséquences", "À lister les dépendances", "À générer la documentation de l'API"]
    answer: 1
    explain: "Un ADR montre ta capacité à raisonner sur des compromis, exactement ce qu'on évalue en entretien pour un poste DevOps."
  - q: "Que penser d'un script qui génère des commits antidatés pour remplir le graphe de contributions ?"
    options: ["Bonne idée pour paraître actif", "À proscrire : c'est malhonnête, détectable et ça ruine la confiance", "Acceptable si le dépôt est privé", "Obligatoire pour passer les filtres ATS"]
    answer: 1
    explain: "Un historique fabriqué se repère vite (commits vides, horaires réguliers, dates incohérentes). Le jour où c'est vu, ta crédibilité entière tombe."
---

## Le problème

Un recruteur technique ou un tech lead consacre **quelques minutes** à ton GitHub, souvent entre deux réunions. S'il voit vingt dépôts nommés `test`, `tuto-docker-2`, `fork-de-truc` sans README, il ferme l'onglet. S'il voit trois projets clairement présentés, qui démarrent avec une commande et expliquent leurs choix, il prépare ses questions d'entretien à partir d'eux. C'est exactement ce que tu veux : que l'entretien parle de **ton** travail.

## Ce qu'ils regardent vraiment

| Élément | Ce qu'il révèle |
|---|---|
| Profil README | Ton positionnement et ta clarté d'expression |
| Dépôts épinglés | Ce que tu considères comme ton meilleur travail |
| README des projets | Ta capacité à documenter, donc à travailler en équipe |
| Historique des commits | Ta discipline : messages clairs, petits commits, branches |
| CI visible (badges, onglet Actions) | Que ton code est testé et livré automatiquement |
| Issues et PR | Ta façon de découper et de suivre un travail |
| Secrets dans l'historique | Un signal d'alarme immédiat |

> [!CAUTION]
> Avant de rendre un dépôt public, vérifie qu'aucun secret n'est dans l'historique : `gitleaks detect` sur le dépôt. Une clé cloud supprimée dans le dernier commit reste visible dans les précédents. Si c'est arrivé, révoque la clé d'abord, réécris l'historique ensuite.

## Le profil README

GitHub affiche le `README.md` d'un dépôt portant **exactement ton pseudo** (`<pseudo>/<pseudo>`) en haut de ton profil. Garde-le sobre et utile :

```markdown
## Bonjour, je suis Camille

Ingénieure DevOps junior (reconversion depuis l'administration réseau), basée à Lyon.
Je construis et j'opère des plateformes : Linux, Docker, Kubernetes, Terraform, GitHub Actions.

### Projets phares
- [relay-platform](https://github.com/camille/relay-platform) : une API déployée sur k3s
  en GitOps, avec observabilité et chaîne d'approvisionnement signée.
- [infra-terraform](https://github.com/camille/infra-terraform) : modules Terraform,
  état distant, plan automatique dans les pull requests.
- [ansible-fleet](https://github.com/camille/ansible-fleet) : rôles testés avec Molecule.

### Certifications
CKA, Terraform Associate (préparation RHCSA en cours)

### Me contacter
LinkedIn : linkedin.com/in/camille-exemple
```

Évite les murs de badges animés, les compteurs de visites et les statistiques générées : ils prennent la place de l'information utile.

## Épingler les bons dépôts

Tu peux épingler six éléments. Une bonne sélection pour un profil DevOps :

1. **Un projet plateforme complet** (le capstone) : c'est ton produit d'appel.
2. **Deux à trois projets ciblés** qui prouvent une compétence chacun (IaC, Ansible, observabilité).
3. **Une contribution open source**, même petite, si tu en as une.
4. **Tes dotfiles ou ta boîte à outils**, s'ils sont propres et testés.

Archive ou rends privés les dépôts de tutoriels suivis pas à pas : ils n'apportent rien et diluent le reste. Garde-les si tu veux, mais ne les mets pas en avant.

## Documenter un projet

### Le README d'un projet

Structure qui fonctionne :

```markdown
# relay-platform
[badge CI] [badge licence]

Déploiement de l'API relay sur Kubernetes en GitOps, avec observabilité et supply chain signée.

## Architecture
(schéma)

## Démarrage rapide
make up   # crée un cluster kind et déploie tout
make test

## Choix techniques
- Argo CD plutôt que Flux : voir docs/adr/0002-argocd.md
- ...

## Ce que j'ai appris / limites connues
## Feuille de route
```

La section **limites connues** est souvent celle qui impressionne le plus : elle montre que tu sais où ton système casserait.

### Le schéma d'architecture

Un schéma vaut mieux que trois paragraphes. Deux options gratuites et versionnables :

- un bloc `mermaid` directement dans le README (GitHub l'affiche) ;
- un fichier draw.io (diagrams.net) exporté en SVG dans `docs/`.

```mermaid
flowchart LR
  dev[Push sur main] --> ci[GitHub Actions]
  ci --> ghcr[(GHCR)]
  ci --> gitops[Dépôt GitOps]
  gitops --> argo[Argo CD]
  argo --> k8s[Cluster k3s]
  k8s --> prom[Prometheus / Grafana]
```

### Les ADR

Un **ADR** est un court fichier Markdown qui fige une décision. Range-les dans `docs/adr/NNNN-titre.md` :

```markdown
# 0002 — Utiliser Argo CD pour le déploiement

Statut : accepté — 2026-03-14

## Contexte
Je dois déployer relay sur trois environnements depuis Git, avec une interface lisible.

## Options
- Argo CD : interface web, app-of-apps, large adoption.
- Flux : plus léger, très orienté CLI.
- kubectl apply en CI : simple, mais pas de réconciliation.

## Décision
Argo CD, pour la visualisation de l'état et le modèle app-of-apps.

## Conséquences
Un composant de plus à opérer et à sécuriser (accès admin, SSO).
```

En entretien, « pourquoi Argo CD et pas Flux ? » devient une question facile : tu as déjà écrit la réponse.

## Le graphe de contributions : rester honnête

Le graphe vert attire l'œil, et il existe des scripts qui le remplissent artificiellement. **N'y touche pas.** Un historique fabriqué se repère vite (commits vides, horaires identiques, dépôts sans contenu) et un tech lead qui le remarque n'aura plus confiance dans rien de ce que tu montres. De toute façon, personne ne recrute sur la densité du graphe.

Ce qui compte vraiment :

- des commits **réguliers et significatifs**, avec des messages clairs (Conventional Commits) ;
- des **pull requests** sur tes propres dépôts, avec une description, même si tu es seul ;
- des **issues** qui découpent ton travail : elles montrent ta méthode.

> [!TIP]
> Active l'affichage des contributions privées dans les paramètres du profil si tu travailles aussi sur des dépôts privés : c'est honnête et cela reflète mieux ton activité réelle.

## Apprendre en public

Apprendre en public, c'est partager ce que tu apprends **pendant** que tu l'apprends. Pour un junior, c'est l'un des leviers les plus efficaces, car cela crée des preuves et du réseau en même temps.

Formats réalistes, du plus léger au plus exigeant :

1. **Un journal dans `devops-journey`** : une entrée par semaine, ce que tu as fait, ce qui a cassé, ce que tu as compris.
2. **Un post LinkedIn par projet terminé** : le problème, un schéma, une leçon, le lien GitHub.
3. **Un blog technique** : un site statique (Hugo, Astro) publié par GitHub Pages, avec un article par sujet approfondi. « Comment j'ai réduit mon image Docker de 900 Mo à 60 Mo » est un excellent article de junior.
4. **Une présentation en meetup** : dix minutes sur un retour d'expérience. Les organisateurs cherchent toujours des orateurs.

Règles simples : écris pour toi d'il y a trois mois, montre les erreurs autant que les réussites, cite tes sources, et ne recopie jamais le contenu des autres.

## Une routine tenable

```text
Chaque semaine     : 3 à 5 sessions de travail, commits poussés, journal mis à jour
Chaque projet fini : README + schéma + ADR, puis un post de partage
Chaque trimestre   : revue du profil, désépingler ce qui a vieilli
```

## À retenir

- Recruteurs et tech leads passent quelques minutes sur ton profil : un profil README clair et six épingles bien choisies.
- Un projet de portfolio se juge à son README : problème, schéma, démarrage en une commande, choix, limites.
- Les ADR transforment tes décisions en réponses d'entretien toutes prêtes.
- Ne fabrique jamais d'historique : la régularité réelle et la qualité des commits comptent, pas le vert.
- Apprendre en public (journal, posts, blog, meetup) crée des preuves et du réseau.
