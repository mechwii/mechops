---
title: "SRE en pratique : incidents, astreinte et postmortems"
description: "Gérer un incident de la détection au postmortem : cycle de vie, rôles (incident commander, communication), niveaux de sévérité, santé de l'astreinte, postmortem sans recherche de coupable et réduction du toil."
track: observabilite
order: 11
kind: lesson
level: avance
duration: 35
objectives:
  - "Décrire les étapes du cycle de vie d'un incident"
  - "Attribuer les rôles d'incident commander, de communication et d'opérations"
  - "Classer un incident selon une grille de sévérité"
  - "Rédiger un postmortem sans recherche de coupable avec des actions suivies"
  - "Identifier et mesurer le toil pour le réduire"
prerequisites:
  - observabilite/10-slo-error-budgets
sources:
  - title: "Parcours Observabilité"
    url: "https://www.stephane-robert.info/docs/observabilite/parcours/"
    author: "Stéphane Robert"
  - title: "Google SRE Book — Managing Incidents"
    url: "https://sre.google/sre-book/managing-incidents/"
  - title: "Google SRE Book — Postmortem Culture"
    url: "https://sre.google/sre-book/postmortem-culture/"
  - title: "Google SRE Book — Eliminating Toil"
    url: "https://sre.google/sre-book/eliminating-toil/"
  - title: "Google SRE Workbook — Being On-Call"
    url: "https://sre.google/workbook/on-call/"
videos:
  - title: "Gestion d'incident et postmortem (recherche)"
    url: "https://www.youtube.com/results?search_query=gestion+incident+postmortem+SRE"
    lang: fr
  - title: "Incident management SRE (search)"
    url: "https://www.youtube.com/results?search_query=sre+incident+management+incident+commander"
    lang: en
quiz:
  - q: "Pendant un incident, quel est le rôle principal de l'incident commander ?"
    options: ["Taper les commandes de remédiation le plus vite possible", "Coordonner : garder la vue d'ensemble, répartir les tâches, prendre les décisions et déléguer", "Rédiger le postmortem pendant l'incident", "Informer la presse"]
    answer: 1
    explain: "L'IC ne doit justement pas avoir les mains dans le terminal. Il coordonne et décide, pendant que les opérations agissent et que la communication informe."
  - q: "Quelle priorité est correcte au début d'un incident ?"
    options: ["Trouver la cause racine avant toute action", "Atténuer l'impact (rollback, bascule, délestage) avant de comprendre la cause racine", "Désigner le responsable", "Ouvrir un ticket et attendre le lendemain"]
    answer: 1
    explain: "On restaure d'abord le service. L'analyse approfondie vient ensuite, au calme, dans le postmortem."
  - q: "Laquelle de ces tâches est du toil ?"
    options: ["Concevoir une nouvelle architecture de cache", "Redimensionner manuellement un volume chaque semaine en suivant la même procédure", "Rédiger un postmortem", "Écrire un outil qui automatise une procédure"]
    answer: 1
    explain: "Le toil est manuel, répétitif, automatisable, sans valeur durable et croît avec le service. Les autres tâches créent de la valeur durable."
  - q: "Que signifie « blameless » dans un postmortem ?"
    options: ["Personne n'est responsable de rien", "On analyse les causes systémiques et les conditions qui ont rendu l'erreur possible, sans punir les personnes", "On ne nomme pas le service touché", "On ne publie pas le postmortem"]
    answer: 1
    explain: "Les personnes ont agi raisonnablement avec l'information qu'elles avaient. On corrige le système (garde-fous, outils, procédures) pour que l'erreur ne puisse plus se produire ou ait moins d'impact."
---

## Le problème : l'incident chaotique

22 h 14, une alerte tombe. Six personnes se connectent à la visio, chacune tape des commandes dans son coin. Deux redémarrent le même service en même temps. Le support client ne sait pas quoi répondre. Le directeur demande toutes les cinq minutes « c'est réparé ? ». Personne ne note rien. À 23 h 40, le service revient sans qu'on sache vraiment pourquoi, et la même panne se reproduit trois semaines plus tard.

Ce qui manque n'est pas la compétence technique, c'est un **processus**. Les pompiers et les services de secours l'ont formalisé depuis longtemps (l'*Incident Command System*) ; le SRE l'a adapté à l'informatique.

## Le cycle de vie d'un incident

```text
 Détection ─▶ Triage ─▶ Mobilisation ─▶ Atténuation ─▶ Résolution ─▶ Postmortem ─▶ Actions
 (alerte,     (sévérité, (IC, canal,     (rollback,     (cause        (analyse,     (suivies
  client)      déclarer)  rôles)          bascule)       corrigée)     leçons)       jusqu'au bout)
```

1. **Détection** : idéalement par une alerte sur symptôme, pas par un client. Mesure le délai de détection (*time to detect*).
2. **Triage** : quelle sévérité ? Faut-il **déclarer** un incident ? Dans le doute, déclare : il est moins coûteux de clore un incident inutile que d'en gérer un tardivement.
3. **Mobilisation** : un canal dédié (`#inc-2026-03-04-relay-errors`), un incident commander, des rôles.
4. **Atténuation** : **restaurer le service d'abord**. Rollback, désactivation d'un feature flag, bascule vers une autre région, délestage. Comprendre vient après.
5. **Résolution** : la cause immédiate est traitée, les métriques sont revenues dans le SLO, la surveillance renforcée est en place.
6. **Postmortem** puis **actions** suivies jusqu'à leur clôture.

> [!IMPORTANT]
> La question la plus rentable en début d'incident est « qu'est-ce qui a changé ? ». Déploiement, configuration, certificat, dépendance, trafic. Garde un journal des changements consultable en une minute, et les annotations de déploiement dans tes dashboards.

## Les rôles

| Rôle | Responsabilité | Ce qu'il ne fait pas |
|---|---|---|
| **Incident commander (IC)** | Coordonne, décide, délègue, tient l'état d'avancement, déclare la fin | Taper les commandes lui-même |
| **Opérations** (*ops lead*) | Diagnostique et agit sur les systèmes, propose les actions à l'IC | Communiquer avec l'extérieur |
| **Communication** | Informe les parties prenantes et les clients à intervalle fixe, met à jour la page de statut | Spéculer sur la cause |
| **Scribe** | Tient la chronologie horodatée des faits et décisions | — |

Sur un petit incident, une seule personne cumule les rôles. Dès que plus de deux personnes interviennent, nomme explicitement un IC : « Je prends le rôle d'IC. Alice, tu prends les opérations. Bob, la communication, point toutes les 30 minutes. » Le rôle d'IC se **transmet** explicitement, notamment lors d'un long incident.

Un modèle de message de communication :

```text
[INCIDENT SEV2 — relay] 22:35
Impact : environ 30 % des créations de notes échouent depuis 22:10.
État : cause probable identifiée (saturation de la base), atténuation en cours.
Prochain point : 23:05 ou dès changement significatif.
```

## Les niveaux de sévérité

Une grille commune évite les débats pendant l'urgence. Exemple :

| Sévérité | Critères | Réponse |
|---|---|---|
| **SEV1** | Service indisponible pour tous, perte de données, faille exploitée | Mobilisation immédiate, IC dédié, direction informée, communication publique |
| **SEV2** | Fonction majeure dégradée pour une partie des utilisateurs, SLO en forte consommation | Astreinte mobilisée, IC désigné, communication interne |
| **SEV3** | Impact mineur, contournement possible | Traitement en heures ouvrées |
| **SEV4** | Aucun impact utilisateur, risque identifié | Ticket |

La sévérité peut être relevée ou abaissée pendant l'incident. Un incident de sécurité suit en plus sa propre procédure (préservation des preuves, obligations de notification, par exemple sous 72 heures à la CNIL en cas de violation de données personnelles).

## Une astreinte soutenable

L'astreinte (*on-call*) est un travail. Si elle épuise l'équipe, la fiabilité finit par baisser. Repères issus des pratiques SRE :

- **rotation** d'au moins six à huit personnes pour une couverture 24/7 sur un seul site, ou *follow-the-sun* entre fuseaux horaires ;
- **charge** : au plus quelques incidents par période d'astreinte, mesurés et revus chaque mois ;
- **un primaire et un secondaire**, avec escalade automatique si le primaire n'accuse pas réception ;
- **passation** formelle en fin de rotation : incidents en cours, silences actifs, points de vigilance ;
- **compensation** en temps ou en argent, encadrée par le droit du travail (en France, l'astreinte est définie par le Code du travail et doit faire l'objet d'une contrepartie) ;
- **droit à la récupération** après une nuit d'intervention.

Toute page doit être actionnable et avoir un runbook. Une alerte réveillant quelqu'un pour rien est un bug à corriger en priorité.

## Le postmortem sans recherche de coupable

Le postmortem est le document qui transforme un incident en apprentissage. Il est **obligatoire** au-delà d'un certain seuil (SEV1 et SEV2, ou consommation de plus de 20 % de l'error budget, ou intervention manuelle en production).

**Blameless** ne veut pas dire sans responsabilité. Cela veut dire qu'on part du principe que chacun a pris des décisions raisonnables avec l'information disponible à ce moment-là. Si une personne a pu supprimer la base de production avec une seule commande, le problème est le système qui l'a permis. Punir produit le silence : les erreurs futures seront cachées au lieu d'être déclarées.

Un modèle :

```text
# Postmortem — relay : erreurs 5xx sur la création de notes (SEV2)
Date : 2026-03-04 · Durée d'impact : 22:10 → 23:02 (52 min) · Rédaction : équipe plateforme
Statut : relu, actions en cours

## Résumé
Une migration de schéma a verrouillé la table notes ; 31 % des créations ont échoué.

## Impact
- ~18 400 requêtes en échec, 46 % de l'error budget mensuel consommé.
- Aucune perte de données. Pas de communication externe nécessaire.

## Chronologie (UTC)
22:05 Déploiement v1.8.0 incluant la migration 0042.
22:10 Début des erreurs (premier 500 dans les logs).
22:21 Alerte RelaySLOFastBurn ; prise d'astreinte.
22:28 IC désigné, canal #inc-relay ouvert.
22:44 Verrou identifié via pg_locks.
22:58 Rollback de la v1.8.0 et annulation de la migration.
23:02 Retour du taux d'erreurs sous le SLO.

## Causes et facteurs contributifs
- La migration ajoutait une colonne avec valeur par défaut et index non concurrent.
- La CI teste les migrations sur une base vide, sans volume réaliste.
- 11 minutes entre le début de l'impact et l'alerte.

## Ce qui a bien fonctionné / ce qui a moins bien fonctionné / où on a eu de la chance

## Actions
| Action | Type | Responsable | Échéance | Ticket |
| Linter de migrations (index CONCURRENTLY) en CI | Prévention | A. | 2026-03-18 | OPS-201 |
| Test de migration sur un jeu de données réaliste | Prévention | B. | 2026-03-31 | OPS-202 |
| Ajouter la fenêtre 5 min/30 s pour les pics courts | Détection | C. | 2026-03-11 | OPS-203 |
```

Les actions sont la partie la plus importante. Chacune a un propriétaire, une échéance et un ticket. Un postmortem dont les actions ne sont jamais faites ne sert à rien. Évite la « cause racine » unique : un incident résulte presque toujours de plusieurs **facteurs contributifs**.

> [!TIP]
> Partage largement les postmortems, et organise une lecture collective mensuelle. Ils forment la meilleure documentation de ton système réel. Des collections publiques (dépôts GitHub « postmortems ») sont aussi une excellente source d'apprentissage.

## Réduire le toil

Le **toil** est le travail opérationnel qui est manuel, répétitif, automatisable, réactif, sans valeur durable, et qui croît linéairement avec la taille du service. Exemples : relancer à la main un job qui échoue, créer des comptes sur demande, purger des disques, appliquer la même procédure de déploiement.

Le SRE de Google fixe un objectif : **au plus 50 % du temps** d'un ingénieur en toil, le reste en travail d'ingénierie qui réduit le toil futur ou améliore le service.

Démarche :

1. **Mesurer** : chaque membre note pendant deux semaines les interruptions et tâches répétitives, avec leur durée.
2. **Prioriser** : fréquence × durée × risque d'erreur humaine.
3. **Éliminer** plutôt qu'automatiser quand c'est possible (la tâche est-elle nécessaire ?).
4. **Automatiser** : script, job planifié, opérateur Kubernetes, libre-service pour les équipes.
5. **Suivre** l'évolution du ratio toil / ingénierie dans le temps.

Les incidents récurrents sont la forme la plus coûteuse de toil : un postmortem dont les actions sont menées à terme est l'outil anti-toil le plus efficace.

## À retenir

- Un incident suit un cycle : détection, triage, mobilisation, atténuation, résolution, postmortem, actions.
- Restaurer le service d'abord, comprendre ensuite ; demander « qu'est-ce qui a changé ? ».
- Rôles explicites : l'IC coordonne sans taper de commandes, la communication informe à intervalle fixe.
- Postmortem blameless, facteurs contributifs multiples, actions avec propriétaire et échéance.
- Le toil se mesure et se réduit ; vise moins de 50 % du temps d'ingénierie.
