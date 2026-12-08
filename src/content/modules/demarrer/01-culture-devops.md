---
title: "Le DevOps, vraiment : culture, flux et mesure"
description: "Ce que recouvre le mot DevOps au-delà des outils : CALMS, les Three Ways, les métriques DORA et ce qu'on attend d'un ingénieur DevOps."
track: demarrer
order: 1
kind: lesson
level: fondamental
duration: 25
objectives:
  - "Expliquer d'où vient le DevOps et quel problème il résout"
  - "Décrire le modèle CALMS et les Three Ways"
  - "Citer et interpréter les quatre métriques DORA"
  - "Distinguer DevOps, SRE et Platform Engineering"
sources:
  - title: "Bien démarrer en DevOps"
    url: "https://www.stephane-robert.info/docs/demarrer/parcours/"
    author: "Stéphane Robert"
  - title: "DORA — Accelerate State of DevOps"
    url: "https://dora.dev/"
  - title: "Google SRE Book (gratuit en ligne)"
    url: "https://sre.google/sre-book/table-of-contents/"
  - title: "roadmap.sh — DevOps"
    url: "https://roadmap.sh/devops"
videos:
  - title: "Qu'est-ce que le DevOps ? (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+devops+c%27est+quoi"
    channel: "Xavki"
    lang: fr
  - title: "What is DevOps? (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+what+is+devops"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Laquelle de ces métriques n'est PAS une métrique DORA ?"
    options: ["Fréquence de déploiement", "Délai de mise en production des changements", "Couverture de tests", "Taux d'échec des changements"]
    answer: 2
    explain: "Les quatre métriques DORA historiques sont : fréquence de déploiement, lead time for changes, change failure rate et temps de restauration. La couverture de tests est utile mais n'en fait pas partie."
  - q: "Dans CALMS, que signifie le « L » ?"
    options: ["Logging", "Lean", "Linux", "Load balancing"]
    answer: 1
    explain: "CALMS = Culture, Automation, Lean, Measurement, Sharing. Le Lean apporte la réduction du gaspillage et des petits lots."
  - q: "Quelle phrase décrit le mieux le SRE selon Google ?"
    options: ["Une équipe qui fait les mises en prod la nuit", "Ce qui arrive quand on demande à des ingénieurs logiciels de concevoir une fonction d'exploitation", "Un synonyme de sysadmin", "Une certification Kubernetes"]
    answer: 1
    explain: "C'est la définition donnée par Ben Treynor Sloss. Le SRE est une implémentation concrète des principes DevOps, avec SLO et error budgets."
---

## Le problème de départ

Pendant longtemps, deux équipes se renvoyaient la balle :

- les **Dev** sont mesurés sur le nombre de fonctionnalités livrées, donc sur le **changement** ;
- les **Ops** sont mesurés sur la disponibilité, donc sur la **stabilité**.

Résultat : des mises en production rares, énormes et risquées, livrées « par-dessus le mur ». Quand ça casse, chacun accuse l'autre. Le terme *DevOps* apparaît en 2009, avec les premiers DevOpsDays à Gand. Il désigne un mouvement qui casse ce mur : **la même équipe est responsable de livrer vite et de rester stable**.

> [!IMPORTANT]
> Le DevOps n'est ni un outil, ni un poste, ni une équipe. C'est une façon d'organiser le travail. Dans les offres d'emploi, « ingénieur DevOps » désigne pourtant un profil concret : quelqu'un qui construit et opère la chaîne qui va du commit à la production.

## CALMS : la grille de lecture

| Lettre | Pilier | En pratique |
|---|---|---|
| **C** | Culture | Responsabilité partagée, postmortems sans recherche de coupable |
| **A** | Automation | Tout ce qui est répété est scripté : build, tests, infra, déploiement |
| **L** | Lean | Petits lots, flux continu, limitation du travail en cours |
| **M** | Measurement | On mesure le flux et la fiabilité, pas l'activité |
| **S** | Sharing | Doc, code et savoirs partagés, *inner source* |

Retiens que **l'automatisation n'est qu'une lettre sur cinq**. Une équipe qui a Kubernetes mais qui déploie une fois par trimestre après trois réunions d'approbation ne « fait pas du DevOps ».

## Les Three Ways

Ce modèle vient de *The Phoenix Project* et du *DevOps Handbook* :

1. **Le flux** : accélérer le passage du code de gauche (dev) à droite (prod). On rend le travail visible, on réduit la taille des lots et on élimine les files d'attente.
2. **Le feedback** : renvoyer rapidement l'information de droite à gauche (tests automatisés, monitoring, alertes) pour corriger tôt.
3. **L'apprentissage continu** : expérimenter, tirer les leçons des incidents et réserver du temps à l'amélioration.

```text
  Dev ──────────────── flux ───────────────▶ Prod
   ▲                                          │
   └──────────── feedback (tests, monitoring) ┘
          + apprentissage (postmortems, expérimentation)
```

## Mesurer : les métriques DORA

Le programme de recherche DORA (*DevOps Research and Assessment*) a étudié des dizaines de milliers d'équipes. Quatre métriques distinguent les équipes performantes :

| Métrique | Question | Élite (ordre de grandeur) |
|---|---|---|
| Deployment frequency | À quelle fréquence livre-t-on en prod ? | À la demande, plusieurs fois par jour |
| Lead time for changes | Combien de temps entre le commit et la prod ? | Moins d'un jour |
| Change failure rate | Quelle part des déploiements provoque un incident ? | Faible (quelques %) |
| Time to restore | Combien de temps pour rétablir après incident ? | Moins d'une heure |

Le résultat le plus important de DORA : **vitesse et stabilité ne s'opposent pas**. Les meilleures équipes sont à la fois les plus rapides et les plus stables, parce que des petits changements fréquents sont plus faciles à tester et à annuler.

> [!TIP]
> En entretien, citer DORA et savoir **comment tu mesurerais** ces métriques dans un pipeline (horodatage du commit, du déploiement et des incidents) fait une vraie différence.

## DevOps, SRE, Platform Engineering

- **DevOps** : la philosophie et l'ensemble des pratiques.
- **SRE** (*Site Reliability Engineering*) : l'approche de Google. On fixe des objectifs de fiabilité (SLO), on mesure le droit à l'erreur (*error budget*) et on limite le travail manuel répétitif (*toil*).
- **Platform Engineering** : une équipe construit une **plateforme interne** (templates, pipelines, environnements à la demande) pour que les équipes produit se servent seules. C'est l'évolution naturelle quand l'organisation grandit.

Ces trois rôles se recoupent. En France comme en Suisse, les intitulés « DevOps Engineer », « SRE », « Cloud Engineer » et « Platform Engineer » recouvrent souvent des missions proches.

## Ce que MechOps va te faire construire

Tout le parcours suit **une seule application fil rouge**, `relay`, une petite API web. Tu vas successivement :

1. l'héberger sur un Linux que tu administres ;
2. la versionner et la tester ;
3. la conteneuriser ;
4. la livrer par un pipeline CI/CD ;
5. provisionner son infra avec Terraform et la configurer avec Ansible ;
6. la déployer sur Kubernetes en GitOps ;
7. l'observer, la sécuriser et la faire tourner dans le cloud.

Chaque étape finit dans **ton** dépôt GitHub. À la fin, ton profil montre une plateforme complète que tu as construite toi-même.

## À retenir

- Le DevOps aligne Dev et Ops sur un objectif commun : livrer vite **et** stable.
- CALMS : l'automatisation n'est qu'un pilier sur cinq.
- DORA : quatre métriques, et la vitesse va avec la stabilité.
- Le SRE et le Platform Engineering sont des mises en œuvre concrètes de ces idées.
