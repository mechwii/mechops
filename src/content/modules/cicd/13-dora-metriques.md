---
title: "Mesurer sa livraison : les métriques DORA depuis le pipeline"
description: "Calculer les métriques DORA à partir des données du pipeline et du dépôt, cartographier la chaîne de valeur et agir sur le lead time sans tomber dans les pièges des indicateurs."
track: cicd
order: 13
kind: lesson
level: expert
duration: 30
objectives:
  - "Définir précisément chaque métrique DORA et la source de données qui l'alimente"
  - "Extraire fréquence de déploiement et lead time des runs GitHub Actions"
  - "Décomposer le lead time avec une cartographie de la chaîne de valeur"
  - "Choisir des actions d'amélioration et éviter les effets pervers des métriques"
prerequisites:
  - "cicd/11-lab-release-auto"
sources:
  - title: "Pipelines CI/CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/parcours/"
    author: "Stéphane Robert"
  - title: "DORA — DORA's software delivery metrics"
    url: "https://dora.dev/guides/dora-metrics-four-keys/"
  - title: "DORA — Research and reports"
    url: "https://dora.dev/research/"
  - title: "Apache DevLake — DORA metrics"
    url: "https://devlake.apache.org/docs/DORA/"
videos:
  - title: "Métriques DORA expliquées (recherche)"
    url: "https://www.youtube.com/results?search_query=m%C3%A9triques+DORA+devops"
    lang: fr
  - title: "DORA metrics explained (search)"
    url: "https://www.youtube.com/results?search_query=dora+metrics+explained+lead+time+deployment+frequency"
    lang: en
quiz:
  - q: "Le lead time for changes DORA se mesure entre quels événements ?"
    options: ["La création du ticket et sa fermeture", "Le commit du changement et son exécution réussie en production", "L'ouverture de la PR et sa revue", "Le début et la fin du pipeline"]
    answer: 1
    explain: "DORA mesure le délai entre le commit et le déploiement en production. Le temps de conception en amont est utile mais relève d'autres indicateurs."
  - q: "Ton pipeline dure 8 minutes mais le lead time médian est de 4 jours. Où chercher en premier ?"
    options: ["Optimiser le cache pip", "Dans les temps d'attente : revue de PR, file de merge, déploiements groupés ou manuels", "Augmenter la taille des runners", "Réduire le nombre de tests"]
    answer: 1
    explain: "Le temps de traitement automatique est négligeable. Le lead time est presque toujours dominé par l'attente entre les étapes."
  - q: "Une direction fixe l'objectif « 10 déploiements par jour par équipe ». Quel risque ?"
    options: ["Aucun, c'est une métrique élite", "La loi de Goodhart : les équipes optimisent le chiffre (déploiements vides, découpages artificiels) au lieu de la capacité réelle", "Les runners vont saturer", "La métrique devient impossible à mesurer"]
    answer: 1
    explain: "Une mesure transformée en objectif cesse d'être une bonne mesure. DORA sert à une équipe pour s'améliorer, pas à comparer ou classer des équipes."
---

## Le problème de départ

« Notre CI/CD est-elle bonne ? » Sans mesure, la réponse dépend de la personne interrogée. Les métriques DORA donnent un langage commun, issu de plusieurs années de recherche sur des dizaines de milliers d'équipes. Mais les afficher dans un tableau de bord ne suffit pas : il faut savoir **d'où vient chaque chiffre**, ce qu'il cache, et quoi en faire. Ton pipeline possède déjà presque toutes les données nécessaires.

## Les métriques et leurs sources

DORA regroupe ses métriques en deux familles, **débit** et **stabilité** :

| Métrique | Définition | Source de données |
|---|---|---|
| Deployment frequency | Nombre de déploiements en production par période | Runs réussis du job de déploiement, objets *deployment* de la forge, historique Argo CD |
| Lead time for changes | Délai entre le commit et son arrivée en production | Horodatage du commit + horodatage du déploiement qui le contient |
| Change failure rate | Part des déploiements qui nécessitent une intervention (rollback, hotfix, incident) | Déploiements liés à un incident ou suivis d'un revert |
| Failed deployment recovery time | Temps pour rétablir le service après un déploiement en échec | Ouverture et résolution des incidents |
| Rework rate | Part des déploiements non planifiés, faits pour corriger un problème en production | Déploiements de type hotfix |

Les quatre premières sont les « four keys » historiques ; la dernière mesure est ajoutée par les rapports récents. Le temps de restauration a été recentré sur les échecs **de déploiement**, pour mesurer la capacité de livraison plutôt que la fiabilité générale du service (qui relève des SLO).

> [!IMPORTANT]
> Débit et stabilité ne s'opposent pas : les équipes les plus rapides sont, en moyenne, aussi les plus stables. Si ta fréquence monte et que ton taux d'échec monte aussi, ce n'est pas la vitesse qui pose problème, c'est la taille des lots ou la qualité des vérifications.

## Définir avant de mesurer

Chaque équipe doit trancher, par écrit :

- **Qu'est-ce qu'un déploiement en production ?** Un run réussi du job `deploy-prod` ? Une synchronisation Argo CD de l'application `relay-prod` ? Pour un client mobile, une publication sur le store ?
- **Qu'est-ce qu'un échec ?** Un rollback, un revert, un hotfix, un incident de sévérité 1 ou 2 relié à un déploiement ?
- **Quel commit compte pour le lead time ?** Le premier commit de la PR (plus honnête, inclut la revue) ou le commit de merge (plus flatteur) ?

Sans ces définitions, deux équipes peuvent afficher le même chiffre pour des réalités opposées.

## Extraire les données de GitHub Actions

Prends `relay` : le workflow `release` publie une image à chaque release. Si ton déploiement en production suit la release (ou si c'est un job `deploy` dédié), les runs réussis donnent la fréquence :

```bash
gh run list --repo <ton-pseudo>/relay --workflow release.yml --branch main \
  --status success --limit 200 \
  --json createdAt,headSha,conclusion > runs.json
```

Pour le lead time, il faut l'heure des commits contenus dans chaque déploiement. Ce script Python calcule la fréquence hebdomadaire et le lead time médian, en mesurant pour chaque déploiement l'âge de tous les commits arrivés depuis le déploiement précédent :

```python
#!/usr/bin/env python3
"""dora.py — fréquence et lead time à partir des runs GitHub Actions (à lancer dans le clone du dépôt)."""
import json
import statistics
import subprocess
from collections import Counter
from datetime import datetime


def ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def commit_times(old: str | None, new: str) -> list[datetime]:
    rng = f"{old}..{new}" if old else new
    out = subprocess.run(["git", "log", "--format=%cI", rng],
                         capture_output=True, text=True, check=True).stdout
    return [datetime.fromisoformat(line) for line in out.split()]


runs = sorted(json.load(open("runs.json")), key=lambda r: r["createdAt"])
weeks = Counter(ts(r["createdAt"]).strftime("%G-S%V") for r in runs)
lead_hours, previous = [], None
for run in runs:
    deployed_at = ts(run["createdAt"])
    for c in commit_times(previous, run["headSha"]):
        lead_hours.append((deployed_at - c).total_seconds() / 3600)
    previous = run["headSha"]

print("Déploiements par semaine :", dict(sorted(weeks.items())))
if len(lead_hours) >= 2:
    print(f"Lead time médian : {statistics.median(lead_hours):.1f} h")
    print(f"Lead time p90    : {statistics.quantiles(lead_hours, n=10)[-1]:.1f} h")
```

```bash
git fetch --all && python3 dora.py
```

Remarques d'expert : utilise la **médiane** et le **p90**, jamais la moyenne (un commit oublié trois mois fausse tout) ; l'heure de commit (`%cI`) change après un rebase, l'heure d'auteur (`%aI`) est plus stable mais peut être très ancienne ; et l'heure de création du run n'est pas l'heure de fin du déploiement, ajoute la durée si elle est significative.

Pour aller au-delà d'un script, la forge sait enregistrer des déploiements : un job avec `environment: production` crée un objet *deployment* consultable (`gh api repos/<pseudo>/relay/deployments`). Côté GitLab, les environnements alimentent nativement des graphiques DORA dans les offres supérieures. Des outils open source comme **Apache DevLake** agrègent forge, CI, Argo CD et outil d'incidents pour calculer les métriques automatiquement.

## La chaîne de valeur : où passe le temps

Le lead time est une somme. Décompose-le avec une **cartographie de la chaîne de valeur** (*value stream mapping*) : pour chaque étape, le temps de traitement (on travaille) et le temps d'attente (on attend).

```text
 commit ─▶ PR ouverte ─▶ 1re revue ─▶ approuvée ─▶ merge ─▶ CI main ─▶ release ─▶ prod
 travail:   10 min        20 min       5 min        1 min    9 min      2 min      4 min
 attente:   2 h           19 h         3 h          0        0          2 j        0
```

Dans cet exemple réaliste, le pipeline (9 minutes) est négligeable ; le lead time est dominé par l'attente de revue et par une release groupée tous les deux ou trois jours. Le ratio *temps de traitement / lead time total* (efficacité du flux) dépasse rarement 15 % dans une équipe qui n'a jamais regardé ce chiffre.

Les données sont dans l'API : `gh pr list --state merged --json createdAt,mergedAt,reviews` donne l'ouverture, les dates de revue et le merge de chaque PR.

## Améliorer le lead time

Par ordre d'impact habituel :

1. **Réduire la taille des lots** : des PR de moins de 200 lignes se relisent en minutes, pas en jours. C'est le levier le plus puissant, et il améliore aussi le taux d'échec.
2. **Réduire l'attente de revue** : convention d'équipe (revue sous quatre heures ouvrées), CODEOWNERS pour router, revue en binôme sur les petits changements.
3. **Supprimer les lots de release** : livrer chaque merge (déploiement continu) ou au moins chaque jour ; feature flags pour le travail inachevé.
4. **Accélérer la CI** seulement si elle dépasse 10 à 15 minutes : parallélisation, cache, tests ciblés, runners plus gros.
5. **Automatiser les approbations manuelles** qui n'apportent rien (signature d'un document que personne ne lit) et garder celles qui protègent réellement (production avec environnement protégé).

Pour la stabilité : tests automatisés pertinents, canary et feature flags, et une procédure de rollback exercée régulièrement.

## Les pièges

- **Loi de Goodhart** : quand une mesure devient un objectif, elle cesse d'être une bonne mesure. Les déploiements vides et les incidents non déclarés apparaissent dès qu'on attache des primes aux chiffres.
- **Comparer des équipes** : un service de paiement et un outil interne n'ont pas le même contexte. DORA sert à une équipe à se comparer **à elle-même** dans le temps.
- **Mesurer l'individu** : ces métriques décrivent un système (équipe, outils, processus), pas une personne.
- **Oublier l'humain** : les recherches DORA montrent aussi l'influence de la culture, de la documentation, de la charge et de l'expérience développeur. Le cadre SPACE complète utilement les métriques de flux.

## À retenir

- Débit (fréquence, lead time) et stabilité (taux d'échec, temps de rétablissement, rework) se mesurent ensemble.
- Écris d'abord tes définitions : ce qu'est un déploiement, un échec, et quel commit compte.
- Les runs de pipeline et l'historique Git suffisent à calculer fréquence et lead time ; médiane et p90, jamais la moyenne.
- Le lead time est dominé par l'attente : petits lots, revues rapides et suppression des releases groupées avant d'optimiser la CI.
- Les métriques servent à l'équipe pour s'améliorer, jamais à classer des équipes ou des personnes.
