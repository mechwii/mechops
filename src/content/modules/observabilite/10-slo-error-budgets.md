---
title: "SLI, SLO et error budgets"
description: "Définir la fiabilité du point de vue de l'utilisateur : choisir des SLI, fixer des SLO réalistes, calculer un error budget, écrire une politique d'error budget et alerter sur le burn rate."
track: observabilite
order: 10
kind: lesson
level: avance
duration: 40
objectives:
  - "Distinguer SLI, SLO et SLA et leurs usages respectifs"
  - "Choisir des SLI de disponibilité et de latence mesurables en PromQL"
  - "Calculer un error budget et un burn rate"
  - "Rédiger une politique d'error budget applicable par l'équipe"
prerequisites:
  - observabilite/06-alerting
sources:
  - title: "SLI, SLO et SLA"
    url: "https://www.stephane-robert.info/docs/observabilite/fondamentaux/sli-slo-sla/"
    author: "Stéphane Robert"
  - title: "Google SRE Book — Service Level Objectives"
    url: "https://sre.google/sre-book/service-level-objectives/"
  - title: "Google SRE Workbook — Implementing SLOs"
    url: "https://sre.google/workbook/implementing-slos/"
  - title: "Google SRE Workbook — Error Budget Policy"
    url: "https://sre.google/workbook/error-budget-policy/"
videos:
  - title: "SLO et error budget (recherche)"
    url: "https://www.youtube.com/results?search_query=SLO+SLI+error+budget+fran%C3%A7ais"
    lang: fr
  - title: "SLIs, SLOs, SLAs explained (search)"
    url: "https://www.youtube.com/results?search_query=google+sre+sli+slo+sla+error+budget"
    lang: en
quiz:
  - q: "Un SLO de disponibilité de 99,9 % sur 30 jours autorise environ combien de minutes d'indisponibilité totale ?"
    options: ["4,3 minutes", "43 minutes", "7,2 heures", "3,6 jours"]
    answer: 1
    explain: "30 jours = 43 200 minutes. 0,1 % de 43 200 = 43,2 minutes."
  - q: "Ton service sert 10 millions de requêtes par mois avec un SLO de 99,5 % de succès. Quel est l'error budget ?"
    options: ["5 000 requêtes en échec", "50 000 requêtes en échec", "500 000 requêtes en échec", "0,5 requête"]
    answer: 1
    explain: "Budget = (1 − 0,995) × 10 000 000 = 50 000 requêtes en échec tolérées sur la période."
  - q: "Pourquoi le SLO interne doit-il être plus strict que le SLA contractuel ?"
    options: ["Pour impressionner le client", "Pour avoir une marge de sécurité : on réagit en interne avant d'enfreindre le contrat et de payer des pénalités", "Parce que le SLA est toujours de 100 %", "C'est imposé par la loi"]
    answer: 1
    explain: "Le SLA engage juridiquement et financièrement. Le SLO, plus exigeant, déclenche les actions correctives avant d'atteindre ce seuil."
  - q: "L'error budget du mois est épuisé au bout de 12 jours. Que prévoit typiquement une politique d'error budget ?"
    options: ["Rien, on attend le mois suivant", "Geler les déploiements de fonctionnalités non critiques et prioriser la fiabilité jusqu'au retour dans le budget", "Augmenter le SLO", "Supprimer les alertes"]
    answer: 1
    explain: "La politique transforme le chiffre en décision : quand le budget est épuisé, l'équipe priorise la fiabilité. Les correctifs de sécurité et de fiabilité restent autorisés."
---

## Le problème : « il faut que ce soit toujours disponible »

Demande à un responsable produit quel niveau de fiabilité il veut : la réponse est presque toujours « 100 % ». C'est impossible, et surtout inutile. Le réseau de l'utilisateur, son opérateur mobile et son navigateur échouent bien plus souvent que 0,01 % du temps : au-delà d'un certain seuil, il ne perçoit plus la différence. Chaque « 9 » supplémentaire coûte en revanche beaucoup plus cher, en infrastructure redondante et en vitesse de livraison.

Le SRE propose un outil pour arbitrer objectivement entre fiabilité et vitesse : le couple **SLO / error budget**.

## Trois termes à ne pas confondre

| Terme | Définition | Exemple | Public |
|---|---|---|---|
| **SLI** (*indicator*) | Une mesure de la qualité de service, idéalement un ratio de bons événements | Part des requêtes HTTP sans erreur 5xx | Ingénieurs |
| **SLO** (*objective*) | La cible pour ce SLI sur une fenêtre | 99,9 % sur 30 jours glissants | Équipe produit et ingénierie |
| **SLA** (*agreement*) | Un engagement contractuel avec des pénalités | 99,5 % par mois, sinon 10 % de remise | Clients, juristes |

Le SLA est **moins strict** que le SLO : le SLO sert d'alarme bien avant la rupture du contrat. Beaucoup de services internes n'ont d'ailleurs aucun SLA, mais devraient avoir des SLO.

## Choisir de bons SLI

Un bon SLI reflète ce que **vit l'utilisateur**. La forme recommandée est un ratio :

```text
SLI = bons événements / événements valides × 100 %
```

Les catégories classiques selon le type de service :

| Type de service | SLI typiques |
|---|---|
| API, site web | Disponibilité (requêtes non 5xx), latence (requêtes sous un seuil) |
| Pipeline de données | Fraîcheur (données de moins de N minutes), complétude, exactitude |
| Stockage | Durabilité, disponibilité en lecture et en écriture |
| Traitement batch | Part des jobs terminés à temps |

Points d'attention :

- **Où mesurer ?** Au plus près de l'utilisateur : load balancer ou ingress plutôt que l'application (qui ne voit pas les requêtes qu'elle n'a jamais reçues). Les sondes synthétiques (blackbox) complètent.
- **Quels événements sont valides ?** Exclus les health checks, les requêtes de robots internes, et décide du sort des 4xx (en général, erreurs du client, donc pas comptées contre toi, sauf 429 qui traduit ta propre saturation).
- **Latence en seuil, pas en moyenne** : « part des requêtes servies en moins de 300 ms » est un ratio mesurable et additionnable ; « p99 inférieur à 300 ms » est plus difficile à agréger sur 30 jours.

Pour `relay`, deux SLI exprimés en PromQL :

```text
# Disponibilité : part des requêtes non 5xx (hors health checks)
sum(rate(relay_http_requests_total{route!~"/healthz|/readyz|/metrics", status!~"5.."}[5m]))
/ sum(rate(relay_http_requests_total{route!~"/healthz|/readyz|/metrics"}[5m]))

# Latence : part des requêtes servies en 300 ms ou moins (bucket le="0.3" requis)
sum(rate(relay_http_request_duration_seconds_bucket{le="0.3", route!~"/healthz|/readyz|/metrics"}[5m]))
/ sum(rate(relay_http_request_duration_seconds_count{route!~"/healthz|/readyz|/metrics"}[5m]))
```

## Fixer le SLO

Commence par **mesurer** ce que le service fait aujourd'hui sur plusieurs semaines, puis fixe un objectif légèrement en dessous de la performance actuelle, validé avec le produit. Un SLO n'est pas une promesse gravée : on le révise chaque trimestre.

| SLO | Indisponibilité tolérée sur 30 jours | Par jour |
|---|---|---|
| 99 % | 7 h 12 min | 14 min 24 s |
| 99,5 % | 3 h 36 min | 7 min 12 s |
| 99,9 % | 43 min 12 s | 1 min 26 s |
| 99,95 % | 21 min 36 s | 43 s |
| 99,99 % | 4 min 19 s | 8,6 s |

Avec 99,99 %, une seule intervention humaine (lire l'alerte, se connecter, comprendre) consomme déjà tout le budget : il faut une remédiation entièrement automatique. Ne choisis pas ce niveau sans en avoir les moyens.

> [!TIP]
> La fenêtre glissante de 30 jours (ou 28 jours, pour avoir toujours quatre week-ends) est la plus courante. Une fenêtre calendaire se remet à zéro le 1er du mois, ce qui incite à « dépenser » le budget en fin de mois.

## L'error budget

L'error budget est le complément du SLO : la quantité d'échec **autorisée**.

```text
error budget = 1 − SLO
SLO 99,9 % → budget = 0,1 % des requêtes valides

Sur 30 jours, 20 millions de requêtes :
  budget = 0,001 × 20 000 000 = 20 000 requêtes en échec
  Un incident de 20 minutes à 50 % d'erreurs pendant un pic de 300 req/s :
  20 × 60 × 300 × 0,5 = 180 000 requêtes en échec → 9 fois le budget mensuel
```

Ce chiffre change la conversation. Le budget n'est pas un échec à éviter à tout prix, c'est une **ressource à dépenser** : déploiements fréquents, expérimentations, maintenances, migrations. Une équipe qui finit chaque mois avec 100 % de budget restant est probablement trop prudente.

Budget restant sur la fenêtre :

```text
1 - (
  (1 - (sum(increase(relay_http_requests_total{status!~"5.."}[30d]))
        / sum(increase(relay_http_requests_total[30d]))))
  / (1 - 0.999)
)
```

Le résultat vaut 1 si aucune erreur, 0 si le budget est consommé, négatif s'il est dépassé. Une requête sur 30 jours est coûteuse : précalcule le SLI sur 5 minutes en recording rule, puis moyenne-le sur la fenêtre.

## La politique d'error budget

Un SLO sans conséquence est un chiffre décoratif. La **politique** écrit à l'avance ce qui se passe selon l'état du budget, et elle est signée par l'ingénierie **et** le produit :

```text
Politique d'error budget — relay (SLO disponibilité 99,9 % / 30 j)

Budget > 50 %   : livraison normale.
Budget 25-50 %  : revue du risque des changements, déploiements progressifs obligatoires.
Budget < 25 %   : seuls les changements à faible risque et les correctifs sont livrés.
Budget épuisé   : gel des fonctionnalités jusqu'au retour au-dessus de 0 ;
                  l'équipe consacre sa capacité à la fiabilité (postmortems, tests, automatisation).
Exceptions      : correctifs de sécurité, correctifs de l'incident lui-même.
Un incident seul consommant plus de 20 % du budget impose un postmortem.
Arbitrage en cas de désaccord : responsable technique + responsable produit.
```

## Alerter sur le burn rate

Le **burn rate** est la vitesse de consommation du budget, rapportée à la vitesse « normale » :

```text
burn rate = taux d'erreur observé / (1 − SLO)

SLO 99,9 %, taux d'erreur observé 1,44 % → burn rate 14,4
→ le budget de 30 jours serait épuisé en 30 / 14,4 ≈ 2 jours
```

Le SRE Workbook recommande une combinaison de règles multi-fenêtres, chacune avec une fenêtre longue (significativité) et une courte (le problème est-il encore en cours ?) :

| Sévérité | Burn rate | Fenêtre longue | Fenêtre courte | Budget consommé au déclenchement |
|---|---|---|---|---|
| Page | 14,4 | 1 h | 5 min | 2 % |
| Page | 6 | 6 h | 30 min | 5 % |
| Ticket | 1 | 3 j | 6 h | 10 % |

Avec des recording rules sur plusieurs fenêtres, la règle de page la plus rapide devient lisible :

```yaml
groups:
  - name: relay-slo-recording
    rules:
      - record: relay:sli_errors:ratio_rate5m
        expr: |
          sum(rate(relay_http_requests_total{status=~"5..", route!~"/healthz|/readyz|/metrics"}[5m]))
          / sum(rate(relay_http_requests_total{route!~"/healthz|/readyz|/metrics"}[5m]))
      - record: relay:sli_errors:ratio_rate1h
        expr: |
          sum(rate(relay_http_requests_total{status=~"5..", route!~"/healthz|/readyz|/metrics"}[1h]))
          / sum(rate(relay_http_requests_total{route!~"/healthz|/readyz|/metrics"}[1h]))
  - name: relay-slo-alerts
    rules:
      - alert: RelaySLOFastBurn
        expr: |
          relay:sli_errors:ratio_rate1h > (14.4 * 0.001)
          and relay:sli_errors:ratio_rate5m > (14.4 * 0.001)
        labels:
          severity: page
        annotations:
          summary: "relay consomme son error budget 14 fois trop vite"
```

Écrire ces règles à la main devient vite fastidieux. Des générateurs comme **Sloth** ou **Pyrra** produisent toutes les recording rules et alertes à partir d'une courte spécification YAML de SLO. Tu les croiseras dans le lab Kubernetes de la piste.

## À retenir

- SLI = mesure (ratio de bons événements), SLO = cible interne, SLA = contrat avec pénalités et moins strict.
- Mesure au plus près de l'utilisateur et exprime la latence en seuil plutôt qu'en percentile.
- Error budget = 1 − SLO : une ressource à dépenser pour livrer, pas une faute.
- Une politique écrite et signée transforme le budget en décisions.
- Alerte sur le burn rate multi-fenêtres plutôt que sur des seuils arbitraires.
