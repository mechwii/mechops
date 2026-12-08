---
title: "Les principes GitOps : Git comme source de vérité"
description: "Comprendre le GitOps à partir des quatre principes OpenGitOps : déclaratif, versionné, tiré automatiquement, réconcilié en continu. Push contre pull, réconciliation et dérive."
track: gitops
order: 1
kind: lesson
level: intermediaire
duration: 25
objectives:
  - "Énoncer et expliquer les quatre principes OpenGitOps"
  - "Comparer un déploiement en push depuis la CI et un déploiement en pull par un agent"
  - "Décrire une boucle de réconciliation et le traitement de la dérive"
  - "Organiser dépôts applicatifs et dépôts de configuration"
prerequisites:
  - "cicd/06-lab-build-push-ghcr"
sources:
  - title: "Argo CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/argocd/parcours/"
    author: "Stéphane Robert"
  - title: "OpenGitOps — Principles"
    url: "https://opengitops.dev/"
  - title: "Flux — Core concepts"
    url: "https://fluxcd.io/flux/concepts/"
  - title: "Argo CD — Overview"
    url: "https://argo-cd.readthedocs.io/en/stable/"
videos:
  - title: "GitOps c'est quoi (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+gitops"
    channel: "Xavki"
    lang: fr
  - title: "What is GitOps (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+gitops+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Lequel n'est PAS un des quatre principes OpenGitOps ?"
    options: ["Déclaratif", "Versionné et immuable", "Tiré automatiquement", "Déployé par la CI avec kubectl"]
    answer: 3
    explain: "Les quatre principes sont : déclaratif, versionné et immuable, tiré automatiquement (pulled), réconcilié en continu. Un kubectl apply lancé par la CI est un modèle push."
  - q: "Quel avantage de sécurité principal apporte le modèle pull ?"
    options: ["Les images sont plus petites", "La CI n'a plus besoin d'identifiants d'accès au cluster ; l'agent dans le cluster ne fait que lire Git", "Git devient chiffré", "Les pods redémarrent plus vite"]
    answer: 1
    explain: "En push, la CI détient un kubeconfig puissant, souvent stocké en secret. En pull, l'agent tourne dans le cluster et sort uniquement vers Git et le registre."
  - q: "Quelqu'un fait « kubectl scale deploy relay --replicas=5 » alors que Git indique 2. Avec self-heal activé, que se passe-t-il ?"
    options: ["Git est mis à jour à 5", "L'agent détecte la dérive et ramène le Deployment à 2", "Rien, la modification est conservée", "Le cluster est supprimé"]
    answer: 1
    explain: "La source de vérité est Git. La réconciliation corrige la dérive. Pour changer durablement le nombre de réplicas, on modifie Git."
  - q: "Pourquoi séparer le dépôt du code applicatif du dépôt de configuration de déploiement ?"
    options: ["GitHub limite la taille des dépôts", "Pour découpler cycles de vie et droits : un changement de config ne relance pas le build, et l'accès en écriture à la prod est restreint", "Argo CD l'exige", "Pour avoir plus de dépôts"]
    answer: 1
    explain: "C'est la pratique la plus répandue : CI dans le dépôt applicatif, état désiré des environnements dans un dépôt de configuration avec ses propres règles de revue."
---

## Le problème de départ

Ta CI publie une image `relay:0.2.0`. Il faut maintenant la faire tourner dans un cluster Kubernetes. Le réflexe : ajouter au pipeline un job qui fait `kubectl apply` ou `helm upgrade`. Ça marche, jusqu'au jour où :

- quelqu'un modifie un Deployment à la main pendant un incident et oublie de le reporter : le cluster ne correspond plus à rien de versionné ;
- tu dois reconstruire un cluster et personne ne sait exactement ce qui y tournait ;
- la CI, qui détient un kubeconfig administrateur, est compromise.

Le **GitOps** répond à ces trois problèmes en inversant le sens du déploiement : un agent dans le cluster **lit** l'état désiré dans Git et l'applique, en permanence.

## Les quatre principes OpenGitOps

Le groupe de travail OpenGitOps (CNCF) a formalisé quatre principes. Un système est GitOps s'il les respecte tous :

| Principe | Ce que ça veut dire | Concrètement |
|---|---|---|
| **1. Déclaratif** | L'état désiré du système est exprimé de façon déclarative | Manifestes YAML, Kustomize, charts Helm : on décrit le résultat, pas les commandes |
| **2. Versionné et immuable** | L'état désiré est stocké de façon à garantir l'immuabilité, le versionnement et l'historique complet | Un dépôt Git : chaque changement est un commit auditable et réversible |
| **3. Tiré automatiquement** | Des agents logiciels récupèrent automatiquement l'état désiré depuis la source | Argo CD ou Flux interrogent Git (ou un registre OCI), personne ne pousse vers le cluster |
| **4. Réconcilié en continu** | Les agents observent en permanence l'état réel et tentent d'appliquer l'état désiré | Boucle de réconciliation qui détecte et corrige les écarts |

Git n'est pas imposé par les principes (on parle de *source*), mais c'est l'implémentation dominante. Un registre OCI contenant des manifestes signés est une alternative de plus en plus utilisée.

> [!IMPORTANT]
> Conséquence directe : **toute modification de l'état de production passe par un commit**, donc par une pull request, une revue et un historique. Le `kubectl edit` en production devient une exception tracée, et il est annulé automatiquement si le self-heal est actif.

## Push contre pull

```text
PUSH (CI qui déploie)
  dev ─▶ Git ─▶ CI ── kubectl apply ──▶ cluster
                 └─ détient les identifiants du cluster

PULL (GitOps)
  dev ─▶ Git app ─▶ CI ─▶ registre (image)
          └─ PR ─▶ Git config ◀── lit ── agent (dans le cluster) ── applique ──▶ cluster
```

| | Push | Pull (GitOps) |
|---|---|---|
| Qui a les droits sur le cluster | La CI (identifiants stockés hors du cluster) | L'agent, dans le cluster |
| Accès réseau | La CI doit joindre l'API du cluster | Le cluster sort vers Git et le registre ; l'API peut rester privée |
| Dérive | Non détectée entre deux déploiements | Détectée et corrigée en continu |
| Reconstruction d'un cluster | Rejouer des pipelines | Installer l'agent, pointer sur le dépôt |
| Retour arrière | Relancer un ancien pipeline | `git revert` |
| Visibilité | Logs de pipeline | État synchronisé, diff, historique dans l'outil |

Le pull a aussi ses coûts : un composant de plus à opérer, une latence de détection (polling toutes les quelques minutes, sauf webhook), et la nécessité de gérer les secrets autrement que comme des variables de CI (leçon dédiée).

## La boucle de réconciliation

C'est le cœur du modèle, et c'est le même principe que les contrôleurs de Kubernetes eux-mêmes :

```text
        ┌─────────────────────────────────────────────┐
        ▼                                             │
  1. lire l'état désiré (Git @ révision)              │
  2. calculer les manifestes (Kustomize / Helm)       │
  3. lire l'état réel (API Kubernetes)                │
  4. comparer ─── identiques ──▶ Synced ──────────────┤
        │                                             │
        └── différents ──▶ OutOfSync ─▶ 5. appliquer ─┘
                       (automatique ou sur clic, selon la politique)
```

Les deux outils de référence, **Argo CD** et **Flux**, implémentent cette boucle. Ils déclenchent une réconciliation à intervalle régulier (de l'ordre de quelques minutes par défaut), à réception d'un webhook de la forge, ou à la demande.

## La dérive

La **dérive** (*drift*) est tout écart entre l'état réel et l'état désiré. Elle a trois origines :

1. **Changement manuel** : `kubectl edit`, `kubectl scale`, modification via un tableau de bord. Avec le self-heal, l'agent l'annule.
2. **Changement légitime par un autre contrôleur** : un HorizontalPodAutoscaler modifie `replicas`, un webhook d'admission injecte un sidecar. Il faut dire à l'agent d'**ignorer** ces champs, sinon il entre en conflit permanent avec l'autre contrôleur.
3. **Ressource supprimée de Git** : elle reste dans le cluster tant que l'option de suppression (*prune*) n'est pas activée.

```yaml
# Argo CD : ignorer le champ replicas géré par un HPA
spec:
  ignoreDifferences:
    - group: apps
      kind: Deployment
      jsonPointers: [/spec/replicas]
```

> [!TIP]
> Un bon réflexe en incident : si tu dois agir vite à la main, **suspends** d'abord la synchronisation automatique de l'application, agis, puis reporte la correction dans Git et réactive. Sinon l'agent annule ta correction en quelques secondes.

## Organiser les dépôts

La configuration la plus courante sépare deux dépôts :

```text
relay/                      (dépôt applicatif)
  relay/  tests/  Dockerfile  .github/workflows/
  → la CI teste, construit, publie ghcr.io/<pseudo>/relay:<tag>
  → puis ouvre une PR dans relay-gitops pour changer le tag

relay-gitops/               (dépôt de configuration)
  apps/relay/base/          manifestes communs
  apps/relay/overlays/dev/  tag et réglages de dev
  apps/relay/overlays/prod/ tag et réglages de prod
  → lu par Argo CD ou Flux
```

Avantages : les droits d'écriture sur la production se gèrent sur un dépôt plus petit et plus surveillé ; un changement de configuration ne relance pas toute la CI applicative ; l'historique du dépôt de configuration **est** le journal des déploiements. Pour une petite équipe, un dossier `deploy/` dans le dépôt applicatif fonctionne aussi, au prix d'un historique mélangé.

Pour les environnements, préfère **des dossiers** (un overlay par environnement sur la même branche) à **des branches** (`dev`, `staging`, `prod`) : les branches d'environnement divergent, se mergent mal, et rendent les différences entre environnements invisibles. La promotion devient une PR qui modifie l'overlay de l'environnement suivant, comme dans le dernier lab de cette piste.

## Ce que le GitOps ne fait pas

- Il ne **construit** pas les images : la CI reste nécessaire, elle s'arrête au registre (et à la PR de mise à jour du tag).
- Il ne **teste** pas : un manifeste invalide mergé sera appliqué. Valide en CI (`kubectl kustomize`, `kubeconform`, politiques) avant le merge.
- Il ne gère pas magiquement l'ordre et les **migrations** : il faut des vagues de synchronisation, des hooks ou des dépendances explicites.
- Il ne remplace pas la **sauvegarde des données** : Git décrit les ressources, pas le contenu de tes volumes.

## À retenir

- GitOps = état désiré déclaratif, versionné dans Git, tiré et réconcilié en continu par un agent dans le cluster.
- Le modèle pull retire les identifiants du cluster de la CI et détecte la dérive en permanence.
- Toute modification de production passe par un commit ; un `git revert` est un retour arrière.
- La dérive se corrige (self-heal) ou s'ignore explicitement quand un autre contrôleur gère le champ.
- Un dépôt de configuration séparé, avec un dossier par environnement, est l'organisation la plus courante.
