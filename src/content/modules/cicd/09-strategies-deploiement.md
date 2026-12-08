---
title: "Stratégies de déploiement : rolling, blue/green, canary et migrations"
description: "Choisir comment mettre en production sans coupure : recreate, rolling, blue/green, canary, shadow, feature flags, retour arrière, et migrations de base en expand/contract."
track: cicd
order: 9
kind: lesson
level: avance
duration: 35
objectives:
  - "Comparer recreate, rolling, blue/green, canary et shadow selon le risque et le coût"
  - "Configurer un rolling update Kubernetes sûr avec probes et maxSurge"
  - "Séparer déploiement et activation grâce aux feature flags"
  - "Planifier une migration de base compatible avec un retour arrière (expand/contract)"
prerequisites:
  - "cicd/06-lab-build-push-ghcr"
sources:
  - title: "Pipelines CI/CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/parcours/"
    author: "Stéphane Robert"
  - title: "Kubernetes — Deployments (rolling update)"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/"
  - title: "Argo Rollouts — Concepts"
    url: "https://argoproj.github.io/argo-rollouts/concepts/"
  - title: "Martin Fowler — Parallel Change (expand/contract)"
    url: "https://martinfowler.com/bliki/ParallelChange.html"
videos:
  - title: "Blue green et canary expliqués (recherche)"
    url: "https://www.youtube.com/results?search_query=d%C3%A9ploiement+blue+green+canary+explication"
    lang: fr
  - title: "Deployment strategies explained (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+deployment+strategies+blue+green+canary"
    lang: en
quiz:
  - q: "Quelle stratégie permet le retour arrière le plus rapide, au prix d'une double capacité temporaire ?"
    options: ["Recreate", "Rolling update", "Blue/green", "Shadow"]
    answer: 2
    explain: "L'ancienne version (blue) reste intacte. Revenir en arrière consiste à rebasculer le routeur, en quelques secondes."
  - q: "Tu renommes la colonne email en contact_email. Quelle séquence est compatible avec un rolling update et un retour arrière ?"
    options: ["Renommer la colonne puis déployer", "Ajouter contact_email, écrire dans les deux colonnes, migrer les données, basculer les lectures, puis supprimer email dans une release ultérieure", "Déployer le code puis renommer", "Arrêter l'application pendant la migration"]
    answer: 1
    explain: "C'est l'expand/contract. Pendant un rolling update, ancienne et nouvelle versions tournent en même temps : le schéma doit convenir aux deux."
  - q: "Que se passe-t-il avec maxUnavailable: 0 et maxSurge: 1 sur un Deployment de 4 réplicas ?"
    options: ["Les 4 pods sont remplacés d'un coup", "Kubernetes crée un pod de la nouvelle version, attend qu'il soit Ready, supprime un ancien, et ainsi de suite", "Le déploiement est bloqué", "Un pod est supprimé avant d'en créer un nouveau"]
    answer: 1
    explain: "Jamais moins de 4 pods prêts, jamais plus de 5 au total. La readinessProbe décide quand un nouveau pod compte comme disponible."
  - q: "Quelle est la principale différence entre un canary et un feature flag ?"
    options: ["Aucune", "Le canary expose une nouvelle version du binaire à une fraction du trafic ; le feature flag active une fonctionnalité dans le code déjà déployé, par utilisateur ou pourcentage", "Le feature flag nécessite Kubernetes", "Le canary ne se mesure pas"]
    answer: 1
    explain: "Canary : stratégie d'infrastructure sur des versions. Feature flag : décision applicative à l'exécution. Ils se combinent très bien."
---

## Le problème de départ

Ton pipeline produit une image `relay:1.4.0`. Il reste une question qui n'a rien de trivial : **comment remplacer la 1.3.2 qui sert du trafic en ce moment**, sans coupure, et avec la possibilité de revenir en arrière en moins d'une minute si les erreurs grimpent ? La stratégie de déploiement répond à cette question. Elle se choisit selon le risque du changement, le coût d'infrastructure acceptable et la maturité de ton observabilité.

## Vue d'ensemble

| Stratégie | Principe | Coupure | Retour arrière | Coût infra | Complexité |
|---|---|---|---|---|---|
| Recreate | Tout arrêter, puis tout démarrer | Oui | Redéployer l'ancienne | x1 | Très faible |
| Rolling | Remplacer les instances par lots | Non | Nouveau rolling vers l'ancienne | x1 + surplus | Faible |
| Blue/green | Deux environnements complets, bascule du trafic | Non | Rebascule instantanée | x2 pendant la bascule | Moyenne |
| Canary | Nouvelle version sur une fraction du trafic, augmentée par paliers | Non | Ramener le poids à 0 | x1 + canary | Élevée |
| Shadow | Trafic réel dupliqué vers la nouvelle version, réponses ignorées | Non | Sans objet | x2 | Élevée |

## Recreate

Toutes les instances sont arrêtées, puis la nouvelle version démarre. Il y a une interruption, mais jamais deux versions en même temps. C'est acceptable pour un batch, un outil interne, ou quand deux versions ne peuvent absolument pas coexister (changement de format de fichier partagé, licence mono-instance). Sur Kubernetes : `strategy: type: Recreate`.

## Rolling update

C'est le défaut des Deployments Kubernetes. Les pods sont remplacés progressivement :

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
spec:
  replicas: 4
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1          # au plus 5 pods au total pendant la mise à jour
      maxUnavailable: 0    # jamais moins de 4 pods prêts
  minReadySeconds: 10      # un pod doit rester Ready 10 s avant d'être compté disponible
  selector:
    matchLabels: { app: relay }
  template:
    metadata:
      labels: { app: relay }
    spec:
      containers:
        - name: relay
          image: ghcr.io/mon-pseudo/relay:1.4.0
          readinessProbe:
            httpGet: { path: /readyz, port: 8080 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /healthz, port: 8080 }
```

La **readinessProbe** est la pièce maîtresse : sans elle, Kubernetes envoie du trafic à un pod qui démarre encore, et un rolling update provoque des erreurs. Avec elle, une nouvelle version qui ne démarre pas reste bloquée sans casser le service : les anciens pods continuent à servir.

```bash
kubectl rollout status deployment/relay --timeout=120s   # échoue si le rollout n'aboutit pas
kubectl rollout history deployment/relay
kubectl rollout undo deployment/relay                      # revenir à la révision précédente
```

> [!WARNING]
> Pendant un rolling update, **deux versions servent du trafic en même temps**. Si la 1.4.0 change le format d'une réponse d'API ou le schéma de la base, la 1.3.2 doit continuer à fonctionner. C'est la contrainte qui structure toute la suite de cette leçon.

## Blue/green

Deux environnements identiques coexistent : *blue* (version actuelle, reçoit le trafic) et *green* (nouvelle version). On teste green en conditions réelles, puis on bascule le routeur. Sur Kubernetes, la version la plus simple joue sur le sélecteur du Service :

```bash
# Deux Deployments : relay-blue (version=1.3.2) et relay-green (version=1.4.0)
kubectl rollout status deployment/relay-green
# bascule
kubectl patch service relay -p '{"spec":{"selector":{"app":"relay","version":"1.4.0"}}}'
# retour arrière, en une commande
kubectl patch service relay -p '{"spec":{"selector":{"app":"relay","version":"1.3.2"}}}'
```

Avantages : retour arrière immédiat, tests sur la vraie infrastructure avant bascule. Limites : capacité doublée pendant la transition, sessions en cours à gérer, et la base de données reste **partagée** entre blue et green, donc la contrainte de compatibilité demeure.

## Canary

On envoie une petite fraction du trafic (1 %, 5 %, puis 25 %...) à la nouvelle version, on **compare ses métriques** à celles de la version stable (taux d'erreur, latence p99), et on progresse ou on annule. C'est la stratégie la plus sûre pour un service à fort trafic, à condition d'avoir des métriques fiables : un canary sans observabilité, c'est un rolling update lent.

Les outils automatisent ces paliers et l'analyse :

```yaml
# Argo Rollouts : remplace le Deployment
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: relay
spec:
  replicas: 10
  strategy:
    canary:
      steps:
        - setWeight: 10
        - pause: { duration: 5m }
        - analysis:
            templates:
              - templateName: taux-erreur-relay   # requête Prometheus sur relay_http_requests_total
        - setWeight: 50
        - pause: { duration: 10m }
  # selector et template identiques à un Deployment
```

Sans contrôleur de trafic, le poids dépend du nombre de pods (1 canary sur 10 = environ 10 %). Avec un ingress controller ou un service mesh (NGINX, Istio, Linkerd, Gateway API), le poids est précis et indépendant du nombre de pods. Flagger est l'alternative à Argo Rollouts dans l'écosystème Flux.

## Shadow (miroir de trafic)

Le trafic de production est **dupliqué** vers la nouvelle version, dont les réponses sont jetées. On observe ses performances et ses erreurs sous une charge réelle, sans aucun impact utilisateur. Idéal pour une réécriture ou un changement de moteur. Piège majeur : les effets de bord. Si la version miroir écrit en base, envoie des e-mails ou débite une carte, elle le fait en double. On réserve le shadow aux lectures ou à des dépendances simulées.

## Feature flags : découpler déploiement et activation

Un **feature flag** est une condition dans le code, pilotée à l'exécution :

```python
if flags.is_enabled("notes-markdown", user_id=user.id):
    body = render_markdown(note.body)
else:
    body = escape(note.body)
```

Conséquences pratiques :

- Le code non terminé part en production **éteint** : c'est ce qui rend possible le trunk-based development.
- L'activation se fait par utilisateur, par groupe (bêta-testeurs, équipe interne) ou par pourcentage, sans redéployer.
- Le retour arrière fonctionnel est un clic, plus rapide que n'importe quel rollback d'image.

Outils : Unleash, Flagsmith, GrowthBook (open source, auto-hébergeables), LaunchDarkly (SaaS), et la spécification **OpenFeature** (CNCF) qui standardise l'API côté code. Dette à surveiller : chaque flag doit avoir un propriétaire et une date de suppression, sinon le code devient un labyrinthe de conditions mortes.

## Retour arrière

| Contexte | Retour arrière |
|---|---|
| Kubernetes impératif | `kubectl rollout undo` |
| GitOps (Argo CD, Flux) | `git revert` du commit qui a changé le tag d'image ; le contrôleur réconcilie |
| Blue/green | Rebascule du routeur |
| Canary | Poids à 0 (automatique si l'analyse échoue) |
| Feature flag | Désactivation du flag |

Règle d'or : **teste ton retour arrière** avant d'en avoir besoin. Un rollback jamais exercé échoue souvent au pire moment, typiquement à cause d'une migration de base irréversible.

## Migrations de base : expand/contract

La base est l'état partagé qui rend le retour arrière difficile. Une migration destructive (suppression ou renommage de colonne) déployée avec le code casse l'ancienne version encore en service et rend le rollback impossible. La méthode **expand/contract** (ou *parallel change*) découpe le changement en étapes compatibles :

```text
Release N    EXPAND   : ajouter contact_email (nullable). Le code écrit dans email ET contact_email,
                        lit toujours email.
Job          MIGRATE  : recopier email vers contact_email pour les lignes existantes (par lots).
Release N+1  SWITCH   : le code lit contact_email, écrit toujours dans les deux.
Release N+2  CONTRACT : le code n'utilise plus email. Une migration supprime la colonne.
```

À chaque étape, la version précédente fonctionne avec le schéma courant : un retour arrière d'une release ne casse rien. Autres règles utiles :

- les migrations sont **versionnées et rejouables** (Alembic, Flyway, Liquibase) et tournent dans un job dédié (Job Kubernetes, hook de pré-synchronisation Argo CD), pas au démarrage de chaque réplica ;
- les opérations lourdes (index sur une grosse table, recopie massive) se font en ligne et par lots pour éviter de verrouiller la table ;
- ajouter une colonne `NOT NULL` sans valeur par défaut sur une table existante est une migration destructive déguisée.

## Choisir

- Outil interne, coupure de quelques secondes acceptable : **rolling** (ou recreate).
- API publique avec trafic modéré : **rolling** bien configuré + **feature flags**.
- Service critique, fort trafic, bonnes métriques : **canary** automatisé.
- Retour arrière instantané exigé, capacité disponible : **blue/green**.
- Réécriture ou changement de moteur : **shadow** d'abord, puis canary.

## À retenir

- Pendant un rolling update, un canary ou un blue/green partageant la base, deux versions coexistent : elles doivent être compatibles.
- La readinessProbe et `maxUnavailable: 0` rendent un rolling update sans coupure.
- Canary = exposition progressive mesurée ; sans métriques fiables, il ne protège rien.
- Les feature flags séparent la mise en production de l'activation et offrent le rollback le plus rapide.
- Expand/contract : jamais de migration destructive dans la même release que le code qui en dépend.
