---
title: "Architecture résiliente : haute disponibilité, multi-AZ, reprise d'activité et Well-Architected"
description: "Concevoir une architecture qui survit aux pannes : haute disponibilité, multi-AZ, RPO et RTO, stratégies de reprise (backup, pilot light, warm standby, actif-actif), tests de reprise et les six piliers Well-Architected."
track: cloud
order: 11
kind: lesson
level: expert
duration: 45
objectives:
  - "Distinguer haute disponibilité et reprise après sinistre, et les relier à des objectifs mesurables"
  - "Définir RPO et RTO avec le métier et en déduire une stratégie de reprise"
  - "Concevoir une architecture multi-AZ sans point de défaillance unique pour relay"
  - "Comparer backup and restore, pilot light, warm standby et actif-actif en coût et en complexité"
  - "Utiliser les six piliers Well-Architected pour revoir une architecture"
prerequisites:
  - cloud/05-compute-stockage-bdd
  - cloud/10-finops
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "AWS Well-Architected Framework"
    url: "https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html"
  - title: "AWS — Disaster recovery options in the cloud"
    url: "https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html"
  - title: "Google SRE Book (gratuit en ligne)"
    url: "https://sre.google/sre-book/table-of-contents/"
videos:
  - title: "Plan de reprise d'activité cloud, RPO et RTO (recherche)"
    url: "https://www.youtube.com/results?search_query=plan+reprise+activit%C3%A9+rpo+rto+cloud"
    lang: fr
  - title: "Disaster recovery strategies on AWS (search)"
    url: "https://www.youtube.com/results?search_query=aws+disaster+recovery+pilot+light+warm+standby"
    lang: en
quiz:
  - q: "Le métier accepte de perdre au plus 5 minutes de données et une interruption d'au plus 1 heure. Que valent RPO et RTO ?"
    options: ["RPO 1 h, RTO 5 min", "RPO 5 min, RTO 1 h", "Les deux à 5 min", "Les deux à 1 h"]
    answer: 1
    explain: "Le RPO mesure la perte de données acceptable (en temps), le RTO la durée d'interruption acceptable. Ils pilotent le choix de la stratégie de reprise et son coût."
  - q: "Quelle stratégie maintient dans la région de secours une copie réduite mais fonctionnelle de toute la plateforme, prête à être agrandie ?"
    options: ["Backup and restore", "Pilot light", "Warm standby", "Actif-actif"]
    answer: 2
    explain: "Le warm standby fait tourner une version réduite de l'ensemble, qu'on agrandit lors de la bascule. Le pilot light ne garde allumé que le cœur (données répliquées), le calcul étant à démarrer."
  - q: "Un déploiement multi-AZ protège contre…"
    options: ["La perte d'une région entière", "La panne d'un datacenter ou d'une zone de la région", "Une suppression accidentelle de la base", "Une erreur de code déployée partout"]
    answer: 1
    explain: "Le multi-AZ couvre la défaillance d'une zone. Une suppression ou un bug se répliquent instantanément dans toutes les zones : seules les sauvegardes, le versioning et les déploiements progressifs y répondent."
  - q: "Quels sont les six piliers du AWS Well-Architected Framework ?"
    options: ["Coût, vitesse, sécurité, cloud, données, IA", "Excellence opérationnelle, sécurité, fiabilité, efficacité des performances, optimisation des coûts, durabilité", "Disponibilité, intégrité, confidentialité, traçabilité, conformité, coût", "Réseau, calcul, stockage, base, IAM, monitoring"]
    answer: 1
    explain: "Les six piliers servent de grille de revue. Google Cloud et Azure publient des cadres équivalents avec des piliers très proches."
---

## Le problème : « tout est redondant »… sauf ce qui casse

Une équipe annonce une architecture « hautement disponible » : deux instances derrière un load balancer. Puis la base unique tombe, ou un administrateur supprime le bucket, ou un déploiement défectueux casse les deux instances en même temps. La résilience ne se décrète pas, elle se **conçoit** à partir d'objectifs, se **chiffre** et se **teste**. Cette leçon donne la méthode, en s'appuyant sur ce que tu as vu tout au long de la piste.

## Haute disponibilité et reprise : deux problèmes différents

| | Haute disponibilité (HA) | Reprise après sinistre (DR) |
|---|---|---|
| Question | Comment continuer à servir malgré une panne locale ? | Comment repartir après un événement majeur ? |
| Pannes visées | Instance, disque, zone | Région, compromission, corruption ou suppression de données, erreur humaine massive |
| Mécanismes | Redondance, multi-AZ, health checks, autoscaling, bascule automatique | Sauvegardes, réplication inter-région ou inter-compte, procédures, infrastructure en code |
| Bascule | Automatique, secondes à minutes | Souvent déclenchée par décision humaine, minutes à heures |

La disponibilité s'exprime en pourcentage sur une période : 99,9 % autorise environ 43 minutes d'indisponibilité par mois, 99,99 % environ 4 minutes. Chaque « 9 » supplémentaire coûte beaucoup plus cher que le précédent. La bonne cible vient du métier et des **SLO** (piste Observabilité), pas de l'ambition technique.

> [!IMPORTANT]
> La disponibilité d'une chaîne de composants en série est le **produit** de leurs disponibilités. Trois composants à 99,9 % en série donnent environ 99,7 %. La redondance (composants en parallèle) est ce qui permet de dépasser la disponibilité d'un composant isolé.

## RPO et RTO : les deux chiffres qui décident de tout

```text
          dernière copie         incident              service rétabli
 ──────────────●─────────────────────✖────────────────────────●──────▶ temps
               │◀──────── RPO ───────▶│◀──────── RTO ─────────▶│
                 données perdues          durée d'interruption
```

- **RPO** (*Recovery Point Objective*) : la quantité maximale de données qu'on accepte de perdre, exprimée en temps. Il dicte la **fréquence des copies** (sauvegarde quotidienne = RPO jusqu'à 24 h ; réplication continue = RPO de quelques secondes).
- **RTO** (*Recovery Time Objective*) : la durée maximale d'interruption acceptable. Il dicte la **quantité d'infrastructure prête** à l'avance et le degré d'automatisation.

Ces objectifs se fixent **avec le métier**, par service : le site vitrine et le service de paiement n'ont pas les mêmes. Pose la question en termes de coût : « une heure d'arrêt coûte combien ? une heure de données perdues coûte combien ? ».

## Concevoir la haute disponibilité : relay en multi-AZ

```text
                        DNS (health checks)
                               │
                     Load balancer régional (multi-AZ)
                ┌──────────────┼──────────────┐
           zone a           zone b          zone c
         relay x2          relay x2        relay x2      ← groupe autoscalé ou Deployment
                │              │               │           réparti sur les zones
                └──────┬───────┴───────┬───────┘
              PostgreSQL primaire (a) ⇄ secours synchrone (b)   ← bascule automatique
              Redis répliqué multi-AZ                            ← cache, compteur de visites
              Stockage objet (régional par nature)
```

La méthode : **chasser les points de défaillance uniques** (SPOF), couche par couche.

| Couche | SPOF classique | Parade |
|---|---|---|
| Entrée | Une seule IP, un seul proxy | Load balancer managé multi-AZ, DNS avec health checks |
| Calcul | Une instance, ou toutes dans la même zone | Groupe autoscalé ou Deployment réparti (contraintes de répartition par zone), health checks `/healthz` et `/readyz` |
| Données | Base unique | Base managée multi-AZ avec secours synchrone, réplicas de lecture |
| Sessions, état | En mémoire d'une instance | Cache externe répliqué, applications sans état |
| Réseau sortant | Une NAT dans une seule zone | Une NAT par zone (c'est un coût, à arbitrer) |
| Dépendances | Une API tierce sans délai d'expiration | Timeouts, retries avec backoff, disjoncteur, mode dégradé |
| Déploiement | Tout mis à jour d'un coup | Déploiement progressif (rolling, canary), rollback rapide |
| Humain | Une seule personne sait faire | Runbooks, IaC, astreinte partagée |

En Kubernetes, la répartition se demande explicitement :

```yaml
spec:
  replicas: 6
  template:
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: topology.kubernetes.io/zone
          whenUnsatisfiable: DoNotSchedule
          labelSelector:
            matchLabels:
              app: relay
```

Complète par un `PodDisruptionBudget` pour que les maintenances ne vident jamais une zone d'un coup.

> [!WARNING]
> Le multi-AZ ne protège **pas** des erreurs logiques : un `DROP TABLE`, un bucket vidé ou un bug déployé se répliquent instantanément dans toutes les zones. Seuls les sauvegardes, le versioning, la restauration à un instant donné (PITR) et les déploiements progressifs y répondent.

## Les stratégies de reprise après sinistre

Quatre stratégies classiques, de la moins chère à la plus chère :

| Stratégie | Dans la région de secours | RPO typique | RTO typique | Coût |
|---|---|---|---|---|
| **Backup and restore** | Seulement des sauvegardes (copiées hors région et hors compte) | Heures | Heures à jours | Faible |
| **Pilot light** | Données répliquées en continu ; le calcul est décrit en code mais éteint | Minutes | Dizaines de minutes à heures | Modéré |
| **Warm standby** | Toute la plateforme tourne en version réduite, prête à être agrandie | Secondes à minutes | Minutes | Élevé |
| **Actif-actif multi-site** | Plusieurs régions servent le trafic en permanence | Proche de zéro | Proche de zéro | Très élevé, complexité forte (cohérence des données) |

```text
 coût ▲
      │                                   ● actif-actif
      │                         ● warm standby
      │              ● pilot light
      │   ● backup and restore
      └──────────────────────────────────────────▶ RPO/RTO plus courts
```

L'infrastructure en code est ce qui rend les stratégies économiques possibles : avec un pilot light, la région de secours est un **module Terraform déjà écrit et testé** que l'on applique avec quelques variables différentes (`region`, `replicas`). Sans IaC, reconstruire une région à la main en quelques heures est irréaliste.

Points souvent oubliés :

- **La copie hors compte** : une compromission du compte principal ne doit pas pouvoir effacer les sauvegardes (compte de sauvegarde séparé, verrouillage *Object Lock* ou coffres immuables).
- **Les dépendances de la reprise** : DNS, identités, secrets, registre d'images et state Terraform doivent être disponibles **pendant** le sinistre. Un state stocké uniquement dans la région sinistrée bloque la reconstruction.
- **Le retour** (*failback*) vers la région principale est une opération aussi délicate que la bascule.

## Tester, sinon rien

Un plan de reprise non testé est une hypothèse. Méthodes, de la plus simple à la plus ambitieuse :

1. **Restauration de test** planifiée d'une sauvegarde dans un environnement isolé, avec mesure de la durée (RTO réel) et de la fraîcheur des données (RPO réel).
2. **Exercice sur table** (*tabletop*) : dérouler le runbook en équipe sur un scénario, sans rien toucher, pour trouver les trous.
3. **Game day** : provoquer une panne réelle en staging (arrêter une zone, couper la base primaire) et observer.
4. **Chaos engineering** : injection de pannes contrôlée et régulière (AWS Fault Injection Service, Chaos Mesh, LitmusChaos), d'abord hors production.

> [!TIP]
> Chaque test produit des actions : un runbook corrigé, une alerte manquante ajoutée, une étape manuelle automatisée. C'est le même esprit que les postmortems sans recherche de coupable.

## Les six piliers Well-Architected

Le **AWS Well-Architected Framework** fournit une grille de revue en six piliers ; Google Cloud et Azure publient des cadres équivalents, aux piliers très proches.

| Pilier | Question centrale | Exemples de pratiques |
|---|---|---|
| **Excellence opérationnelle** | Sait-on opérer et améliorer le système ? | IaC, déploiements petits et réversibles, runbooks, observabilité, postmortems |
| **Sécurité** | Les données et systèmes sont-ils protégés ? | IAM au moindre privilège, chiffrement, traçabilité, réponse à incident |
| **Fiabilité** | Le système résiste-t-il aux pannes et se rétablit-il ? | Multi-AZ, quotas suivis, sauvegardes testées, reprise automatisée |
| **Efficacité des performances** | Utilise-t-on les bonnes ressources ? | Bon type de service, mesure, mise en cache, expérimentation |
| **Optimisation des coûts** | Paie-t-on le juste prix pour la valeur produite ? | Tags, rightsizing, modèles d'achat, suppression du gaspillage |
| **Durabilité** | Minimise-t-on l'impact environnemental ? | Utilisation élevée des ressources, régions à faible intensité carbone, rétention des données raisonnée |

Les piliers entrent en **tension** : le warm standby améliore la fiabilité et dégrade le coût ; un actif-actif complexifie l'exploitation. Une revue Well-Architected n'a pas pour but de tout cocher, mais de **rendre ces arbitrages explicites** et documentés. L'outil **AWS Well-Architected Tool** (gratuit dans la console) guide la revue par questions.

## La démarche complète

1. Avec le métier : disponibilité cible (SLO), RPO et RTO par service.
2. Supprimer les SPOF dans la région : multi-AZ, applications sans état, base managée avec secours.
3. Choisir la stratégie de DR qui tient RPO et RTO au coût le plus bas.
4. Tout écrire en code : infrastructure, procédures de bascule, runbooks versionnés.
5. Tester régulièrement : restaurations, game days, puis chaos engineering.
6. Revoir l'ensemble avec les six piliers, au moins une fois par an ou à chaque changement majeur.

## À retenir

- La HA traite les pannes locales (instance, zone) ; la DR traite les sinistres majeurs, la corruption et la compromission.
- RPO (données perdues) et RTO (durée d'arrêt) se fixent avec le métier et dictent la stratégie et son coût.
- Le multi-AZ supprime les SPOF d'infrastructure mais ne protège pas des erreurs logiques : sauvegardes, PITR et copies hors compte restent indispensables.
- Backup and restore, pilot light, warm standby, actif-actif : du moins cher au plus résilient, rendus réalistes par l'IaC.
- Un plan de reprise non testé n'existe pas ; les six piliers Well-Architected structurent la revue et explicitent les arbitrages.
