---
title: "Workflows Git : trunk-based, GitHub flow, GitFlow et branches de release"
description: "Comparer les grands modèles de branches, comprendre leur impact sur la CI/CD et les métriques DORA, et choisir le workflow adapté à ton produit et à ton équipe."
track: git
order: 6
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Décrire trunk-based development, GitHub flow, GitFlow et les branches de release"
  - "Relier la durée de vie des branches au risque d'intégration et aux métriques DORA"
  - "Utiliser des feature flags pour livrer du code inachevé sans risque"
  - "Choisir et justifier un workflow selon le type de produit livré"
prerequisites:
  - git/05-collaboration-github
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "DORA — Trunk-based development"
    url: "https://dora.dev/capabilities/trunk-based-development/"
  - title: "trunkbaseddevelopment.com"
    url: "https://trunkbaseddevelopment.com/"
  - title: "Pro Git — Travailler avec les branches"
    url: "https://git-scm.com/book/fr/v2/Les-branches-avec-Git-Travailler-avec-les-branches"
videos:
  - title: "GitFlow vs trunk-based (recherche)"
    url: "https://www.youtube.com/results?search_query=gitflow+vs+trunk+based+development"
    lang: en
  - title: "Workflow Git en équipe (recherche)"
    url: "https://www.youtube.com/results?search_query=workflow+git+%C3%A9quipe+gitflow+github+flow"
    lang: fr
quiz:
  - q: "Selon les recherches DORA, quelle pratique caractérise le trunk-based development efficace ?"
    options: ["Des branches de fonctionnalité de plusieurs semaines", "Peu de branches actives, fusionnées au moins une fois par jour, sans gel du code", "Une branche develop obligatoire", "Des releases trimestrielles"]
    answer: 1
    explain: "DORA associe la performance à moins de trois branches actives, une intégration quotidienne dans le tronc et l'absence de périodes de gel."
  - q: "Comment livrer une fonctionnalité inachevée dans main sans l'exposer aux utilisateurs ?"
    options: ["La laisser dans une branche longue", "La cacher derrière un feature flag désactivé", "Commenter le code", "Créer un tag beta"]
    answer: 1
    explain: "Le feature flag découple le déploiement (le code est en prod) de l'activation (la fonctionnalité est visible). C'est ce qui rend les branches courtes possibles."
  - q: "Dans quel cas GitFlow reste-t-il pertinent ?"
    options: ["Une API web déployée plusieurs fois par jour", "Un logiciel installé chez les clients avec plusieurs versions maintenues en parallèle", "Un site statique", "Un prototype"]
    answer: 1
    explain: "GitFlow et les branches de release servent quand plusieurs versions vivent en même temps chez les utilisateurs. Pour un service déployé en continu, ils ajoutent surtout de la latence."
  - q: "Un correctif urgent doit aller en 2.3.x alors que main prépare la 2.4. Quelle approche est la plus propre en modèle release branches ?"
    options: ["Corriger dans release/2.3 uniquement", "Corriger dans main puis cherry-pick vers release/2.3", "Fusionner main dans release/2.3", "Réécrire l'historique de release/2.3"]
    answer: 1
    explain: "On corrige d'abord le tronc pour ne jamais oublier le correctif dans les versions futures, puis on le reporte avec git cherry-pick -x sur la branche de maintenance."
---

## Le problème de départ

Git n'impose aucune organisation : il permet autant de branches que tu veux, avec n'importe quels noms et n'importe quelle durée de vie. Sans convention, chaque développeur fait différemment, les branches vivent des semaines et la fusion finale tourne au cauchemar : c'est le **merge hell**. Un *workflow* est une convention d'équipe qui répond à quatre questions :

1. D'où part une branche de travail ?
2. Combien de temps vit-elle ?
3. Où et comment est-elle intégrée ?
4. Quel état du dépôt part en production ?

## Le principe qui gouverne tout : intégrer souvent

Plus une branche diverge longtemps, plus l'intégration est coûteuse et risquée. Le coût n'est pas linéaire : deux branches d'une semaine qui touchent le même module produisent des conflits de conception, pas seulement de lignes. L'**intégration continue**, au sens original du terme, signifie que **chacun intègre son travail dans le tronc commun au moins une fois par jour**. Un serveur qui lance des tests sur des branches isolées depuis trois semaines ne fait pas de l'intégration continue.

Les recherches DORA vont dans le même sens : le *trunk-based development* fait partie des capacités techniques associées aux équipes les plus performantes, avec ces repères concrets :

- moins de trois branches actives à un instant donné ;
- des branches fusionnées dans le tronc au moins une fois par jour ;
- pas de période de gel du code ni de phase d'intégration dédiée.

## Trunk-based development

Tout le monde travaille sur **une seule branche principale**, le tronc (`main`). Deux variantes :

- **commits directs sur main**, adaptés aux petites équipes très expérimentées avec une CI rapide et fiable ;
- **branches très courtes** (quelques heures, deux jours maximum) fusionnées par PR, la variante la plus répandue.

```text
main  ●──●──●──●──●──●──●──●──●──●──▶  (déployable à tout moment)
       ╲╱    ╲╱       ╲╱   ╲╱
    branches de quelques heures
```

Ce qui le rend possible :

- **une CI rapide** (idéalement moins de dix minutes) qui bloque toute PR rouge ;
- **des feature flags** pour fusionner du code inachevé sans l'activer ;
- **des petits changements** et une revue rapide ;
- **un déploiement automatisé** depuis main.

```python
# Un feature flag minimal : le code est livré, la fonctionnalité reste éteinte
import os

def notes_export_enabled() -> bool:
    return os.environ.get("FEATURE_NOTES_EXPORT", "false").lower() == "true"
```

> [!NOTE]
> Les feature flags ont un coût : chaque drapeau double les chemins de code à tester. Supprime un drapeau dès que la fonctionnalité est stabilisée. Pour un usage avancé (activation progressive, par client), des outils comme Unleash ou OpenFeature existent.

## GitHub flow

C'est le trunk-based development avec PR systématiques, formalisé par GitHub :

1. `main` est toujours déployable ;
2. pour tout changement, crée une branche descriptive depuis main (`feat/readyz`, `fix/timeout-db`) ;
3. commite et pousse régulièrement ;
4. ouvre une PR tôt (en *draft* si besoin) pour discuter ;
5. après revue et CI verte, fusionne ;
6. déploie immédiatement après la fusion.

```bash
git switch main && git pull
git switch -c feat/readyz
# ... commits ...
git push -u origin feat/readyz
gh pr create --draft --fill
# ... revue, CI verte ...
gh pr merge --squash --delete-branch
```

C'est le modèle le plus simple et celui qui convient à la grande majorité des services web et des dépôts d'infrastructure. **C'est le modèle que suit MechOps** pour `relay` et tes dépôts.

## GitFlow

Proposé en 2010 par Vincent Driessen, GitFlow utilise deux branches permanentes et trois familles de branches temporaires :

| Branche | Rôle | Part de | Fusionnée dans |
|---|---|---|---|
| `main` | Historique des versions publiées, une par tag | | |
| `develop` | Intégration de la prochaine version | `main` | |
| `feature/*` | Une fonctionnalité | `develop` | `develop` |
| `release/*` | Stabilisation d'une version | `develop` | `main` et `develop` |
| `hotfix/*` | Correctif urgent en production | `main` | `main` et `develop` |

```text
main     ●───────────────●──────────●─────▶   (v1.0)      (v1.1)  (v1.1.1)
          ╲             ╱ ╲        ╱ ╲
hotfix     ╲           ╱   ╲      ╱   ●──●
develop     ●──●──●──●●─────●──●─●──────────▶
              ╲   ╱   ╲release╱
feature        ●─●     ●──●──●
```

Ses atouts : un cadre explicite, adapté aux produits **versionnés et livrés par paquets** (logiciel installé, application mobile, firmware), avec phase de recette. Ses défauts pour un service en livraison continue :

- les fonctionnalités attendent dans `develop`, puis dans `release/*`, avant la production : le **lead time** s'allonge ;
- les doubles fusions (release et hotfix vers deux branches) sont des occasions d'oubli ;
- les branches de fonctionnalité ont tendance à vivre longtemps.

> [!NOTE]
> L'auteur de GitFlow a lui-même ajouté en 2020 une note en tête de son article : pour les applications web livrées en continu, il recommande un workflow plus simple comme GitHub flow.

## Branches de release

Entre les deux extrêmes, le modèle **release branches** garde un tronc unique et ne crée une branche que pour **maintenir** une version publiée :

```text
main         ●──●──●──●──●──●──●──●──●──▶
                   │           │
release/2.3        ●──●(fix)   │           (2.3.0, 2.3.1)
                               │
release/2.4                    ●──●        (2.4.0, 2.4.1)
```

Règle essentielle : **on corrige d'abord sur main**, puis on reporte le correctif sur les branches de release encore maintenues. Le contraire garantit qu'un bug corrigé en 2.3.1 réapparaîtra en 2.4.0.

```bash
git switch main
git commit -m "fix: close db connection on timeout"     # le correctif part du tronc
git switch release/2.3
git cherry-pick -x <empreinte-du-correctif>            # -x note l'origine dans le message
git tag -a v2.3.1 -m "v2.3.1"
```

C'est le modèle de beaucoup de projets open source (Kubernetes maintient ainsi plusieurs versions mineures en parallèle).

## Et les environnements ?

Une erreur classique consiste à créer une branche par environnement (`dev`, `staging`, `prod`) et à « promouvoir » en fusionnant de l'une à l'autre. Les branches divergent vite, et ce qui tourne en prod n'est plus exactement ce qui a été testé en staging. Préfère :

- **un seul artefact** (image Docker taguée par empreinte de commit ou version) construit une fois depuis main ;
- **une promotion de cet artefact** d'environnement en environnement, par pipeline ou par PR dans un dépôt GitOps qui change seulement le tag déployé.

Tu verras ce modèle en détail dans les pistes CI/CD et GitOps.

## Choisir

| Critère | Trunk-based / GitHub flow | Release branches | GitFlow |
|---|---|---|---|
| Fréquence de livraison | Plusieurs fois par jour | Par version | Par version, avec recette |
| Versions maintenues en parallèle | Une seule (la prod) | Plusieurs | Une ou deux |
| Prérequis | CI rapide, feature flags, tests solides | Discipline de cherry-pick | Rigueur sur les doubles fusions |
| Lead time | Court | Moyen | Long |
| Cas typique | API, site, IaC, outils internes | Projet open source, produit on-premise | Application mobile, logiciel packagé |

> [!TIP]
> En entretien, ne présente pas un workflow comme « le meilleur ». Explique le compromis : « pour un service déployé en continu, je pars sur GitHub flow avec des branches de moins de deux jours et des feature flags, parce que ça raccourcit le lead time mesuré par DORA ; si on devait maintenir plusieurs versions chez des clients, j'ajouterais des branches de release ».

## À retenir

- Un workflow répond à : d'où part une branche, combien de temps elle vit, où elle est intégrée, ce qui part en prod.
- Intégrer souvent est le principe central : les branches longues coûtent cher et allongent le lead time.
- Trunk-based et GitHub flow conviennent à la plupart des services, à condition d'avoir une CI rapide et des feature flags.
- GitFlow et les branches de release servent quand plusieurs versions vivent en parallèle ; on corrige sur main puis on cherry-pick.
- Pas de branche par environnement : on promeut un artefact unique.
