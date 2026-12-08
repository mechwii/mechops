---
title: "Platform engineering : construire une plateforme interne comme un produit"
description: "Pourquoi les organisations construisent une IDP, ce que sont les golden paths, comment Backstage structure catalogue et templates, et comment piloter une plateforme comme un produit."
track: plateforme
order: 1
kind: lesson
level: expert
duration: 40
objectives:
  - "Expliquer le problème de charge cognitive qu'une plateforme interne résout"
  - "Décrire les capacités d'une IDP selon le livre blanc CNCF sur les plateformes"
  - "Concevoir un golden path et le matérialiser avec un template Backstage"
  - "Appliquer les Team Topologies pour positionner une équipe plateforme"
  - "Définir des métriques de succès d'une plateforme traitée comme un produit"
sources:
  - title: "Cloud native : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/cloud-native/parcours/"
    author: "Stéphane Robert"
  - title: "CNCF TAG App Delivery — Platforms White Paper"
    url: "https://tag-app-delivery.cncf.io/whitepapers/platforms/"
  - title: "Backstage — documentation officielle"
    url: "https://backstage.io/docs/overview/what-is-backstage"
  - title: "Backstage — Software Templates"
    url: "https://backstage.io/docs/features/software-templates/"
videos:
  - title: "Platform engineering explained (search)"
    url: "https://www.youtube.com/results?search_query=platform+engineering+internal+developer+platform+explained"
    channel: "TechWorld with Nana"
    lang: en
  - title: "Backstage : portail développeur (recherche)"
    url: "https://www.youtube.com/results?search_query=backstage+portail+d%C3%A9veloppeur+tutoriel"
    lang: fr
quiz:
  - q: "Quel est l'objectif principal d'une plateforme interne selon le livre blanc CNCF ?"
    options: ["Remplacer toutes les équipes Ops", "Réduire la charge cognitive des équipes produit en offrant des capacités en libre-service cohérentes", "Imposer Kubernetes à toutes les équipes", "Centraliser tous les déploiements dans une seule équipe"]
    answer: 1
    explain: "Le livre blanc insiste sur le libre-service et la réduction de la charge cognitive. Une plateforme qui centralise les déploiements recrée un goulot d'étranglement, l'inverse du but."
  - q: "Dans Backstage, quel fichier déclare un composant dans le catalogue ?"
    options: ["backstage.json", "catalog-info.yaml", "app-config.yaml uniquement", "Chart.yaml"]
    answer: 1
    explain: "Chaque dépôt contient un catalog-info.yaml (kind Component, API, Resource…). app-config.yaml configure l'instance Backstage elle-même, pas les entités."
  - q: "Dans les Team Topologies, quel mode d'interaction une équipe plateforme mature doit-elle viser avec les équipes produit ?"
    options: ["Collaboration permanente", "X-as-a-Service", "Facilitation exclusive", "Aucune interaction"]
    answer: 1
    explain: "La cible est X-as-a-Service : l'équipe produit consomme la plateforme sans ticket ni réunion. La collaboration est utile ponctuellement, pour découvrir un besoin, mais coûte cher si elle dure."
  - q: "Qu'est-ce qui distingue un golden path d'une règle imposée ?"
    options: ["Il est écrit en YAML", "Il est la voie la plus facile et supportée, mais on peut en sortir en assumant la charge", "Il est validé par la direction", "Il est réservé aux équipes seniors"]
    answer: 1
    explain: "Un golden path attire par sa commodité plutôt que par l'obligation. Les équipes peuvent dévier, à condition d'assumer l'exploitation de ce qu'elles sortent du chemin."
---

## Le problème : la charge cognitive

Une équipe produit de six personnes qui veut livrer une API en 2026 doit, en théorie, maîtriser : Dockerfile, registre d'images, pipeline CI, manifestes Kubernetes ou chart Helm, Argo CD, secrets, certificats TLS, DNS, dashboards Grafana, alertes, politiques réseau, scans de sécurité, base de données managée, sauvegardes. C'est le revers du « you build it, you run it » : sans aide, chaque équipe réinvente sa chaîne, avec des niveaux de qualité très variables.

Deux échecs classiques en découlent :

- **Le ticket-ops** : une équipe Ops centrale reçoit des demandes (« crée-moi un namespace », « ouvre ce flux »). Elle devient un goulot, et le lead time explose.
- **Le chaos distribué** : chaque équipe fait comme elle veut. Vingt façons de déployer, aucune mutualisation, la sécurité et la conformité deviennent ingérables.

Le **platform engineering** propose une troisième voie : une équipe dédiée construit une **plateforme interne de développement** (IDP, *Internal Developer Platform*) qui expose des capacités en libre-service, avec de bons choix par défaut.

## Ce qu'est (et n'est pas) une IDP

Le livre blanc *Platforms* du TAG App Delivery de la CNCF définit une plateforme comme un ensemble intégré de capacités, présentées selon les besoins de ses utilisateurs. Il liste notamment ces capacités :

| Capacité | Exemple concret |
|---|---|
| Provisionner des environnements | Namespace + quotas + RBAC créés à la demande |
| Infrastructure et services | Base PostgreSQL, bucket, file de messages via une API (Crossplane, Terraform) |
| Build et livraison | Pipeline CI standard, image signée, déploiement GitOps |
| Observabilité | Métriques, logs, traces branchés automatiquement |
| Sécurité et identité | Secrets, certificats, politiques d'admission |
| Documentation et découverte | Catalogue des services, de leurs propriétaires et de leurs API |

L'interface vers ces capacités peut prendre plusieurs formes : un **portail** (Backstage), une **CLI**, une **API** Kubernetes (CRD), ou simplement des **dépôts template** et une documentation impeccable.

> [!IMPORTANT]
> Backstage n'est pas une plateforme. C'est un portail, une interface. Installer Backstage sans capacités derrière (pipelines, provisionnement, observabilité) donne un joli catalogue vide. Commence par les capacités, le portail vient après.

## Golden paths

Un **golden path** (Spotify parle de *golden path*, Netflix de *paved road*) est le chemin recommandé, outillé et supporté pour réaliser une tâche courante : « créer un nouveau service HTTP en Python », « ajouter une base de données ». Ses propriétés :

1. **Optionnel** : on peut en sortir, mais on assume alors l'exploitation de ce qu'on a choisi.
2. **Plus facile que l'alternative** : s'il faut 40 minutes de doc pour l'utiliser, personne ne l'empruntera.
3. **Transparent** : le code généré appartient à l'équipe, elle peut le lire et le modifier.
4. **Maintenu** : quand la plateforme évolue (nouvelle version de base d'image, nouvelle règle de sécurité), les services issus du chemin en profitent.

Concrètement, pour l'app fil rouge `relay`, un golden path « API Python » générerait : un dépôt avec le squelette Flask, un Dockerfile multi-stage, un workflow GitHub Actions (tests, scan, build, signature), un chart Helm ou des manifestes Kustomize, une Application Argo CD, un `ServiceMonitor` et un dashboard par défaut.

## Backstage en pratique

Backstage (projet CNCF, initié chez Spotify) repose sur trois briques principales.

### Le catalogue logiciel

Chaque dépôt déclare ses entités dans un `catalog-info.yaml` :

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: relay
  description: API de notes, application fil rouge
  annotations:
    github.com/project-slug: mon-pseudo/relay
    backstage.io/techdocs-ref: dir:.
  tags: [python, flask]
spec:
  type: service
  lifecycle: production
  owner: team-notes
  system: notes-platform
  providesApis: [relay-api]
  dependsOn: [resource:notes-db]
```

Le catalogue répond aux questions que tout le monde se pose en incident : *à qui appartient ce service ? De quoi dépend-il ? Où est sa doc ?* Les kinds principaux sont `Component`, `API`, `Resource`, `System`, `Domain`, `Group` et `User`.

### Les Software Templates

Le *scaffolder* exécute un template déclaratif : il demande des paramètres, génère des fichiers à partir d'un squelette, crée le dépôt et l'enregistre au catalogue.

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: python-api
  title: API Python (golden path)
spec:
  owner: team-platform
  type: service
  parameters:
    - title: Informations
      required: [name, owner]
      properties:
        name:
          type: string
          pattern: "^[a-z][a-z0-9-]{2,30}$"
        owner:
          type: string
          ui:field: OwnerPicker
  steps:
    - id: fetch
      action: fetch:template
      input:
        url: ./skeleton
        values:
          name: ${{ parameters.name }}
          owner: ${{ parameters.owner }}
    - id: publish
      action: publish:github
      input:
        repoUrl: github.com?owner=mon-org&repo=${{ parameters.name }}
    - id: register
      action: catalog:register
      input:
        repoContentsUrl: ${{ steps.publish.output.repoContentsUrl }}
        catalogInfoPath: /catalog-info.yaml
```

### TechDocs et plugins

TechDocs génère un site de documentation à partir du Markdown présent dans chaque dépôt (*docs-like-code*, via MkDocs). L'écosystème de plugins affiche dans la fiche d'un service ses pipelines, son état Argo CD, ses alertes ou ses coûts.

> [!WARNING]
> Backstage est une application TypeScript que **tu** compiles et maintiens (une app React + un backend Node). Les montées de version et les plugins demandent un vrai investissement. Pour une organisation de 30 développeurs, un bon README de templates et un dépôt `platform-docs` peuvent suffire. Des offres managées existent si tu veux le portail sans la maintenance.

## La plateforme comme produit

L'erreur la plus fréquente est de construire la plateforme qu'on imagine utile, sans demander à personne. Traiter la plateforme **comme un produit**, c'est :

- avoir un **product owner** de plateforme et une roadmap publique ;
- faire de la **recherche utilisateur** : entretiens, observation d'un développeur qui crée un service ;
- mesurer l'**adoption** : part des services sur le golden path, nombre de déviations ;
- mesurer l'**effet** : lead time et fréquence de déploiement DORA des équipes utilisatrices, temps jusqu'au premier déploiement d'un nouveau service (*time to first deploy*), satisfaction (enquêtes de type SPACE ou NPS interne) ;
- **déprécier** proprement ce qui ne sert plus.

Le livre blanc CNCF et son modèle de maturité (*Platform Engineering Maturity Model*) décrivent cette progression : d'une plateforme provisoire et ad hoc vers une plateforme mesurée, optimisée et réellement en libre-service.

## Team Topologies

Le livre *Team Topologies* (Skelton et Pais) fournit le vocabulaire organisationnel :

| Type d'équipe | Rôle |
|---|---|
| Stream-aligned | Livre de la valeur sur un flux métier (l'équipe `relay`) |
| Platform | Fournit des services internes qui réduisent la charge des autres |
| Enabling | Accompagne temporairement pour transmettre une compétence |
| Complicated subsystem | Possède un composant demandant une expertise rare |

Trois modes d'interaction : **collaboration** (travailler ensemble, cher mais utile pour découvrir), **X-as-a-Service** (consommer sans friction) et **facilitation** (coaching). Une plateforme mature tend vers X-as-a-Service. La loi de Conway rappelle que l'architecture technique finit par refléter la structure de communication : si la plateforme exige un ticket pour chaque namespace, ton architecture héritera de ce goulot.

## Par où commencer

```text
1. Interroger 5 équipes : où perdent-elles du temps ?
2. Choisir UN parcours douloureux (ex. « nouveau service jusqu'en prod »)
3. Construire la plateforme minimale viable (TVP : thinnest viable platform)
   → un dépôt template + un pipeline réutilisable + une Application Argo CD
4. Mesurer le time-to-first-deploy avant / après
5. Itérer, puis seulement ajouter un portail
```

> [!TIP]
> En entretien pour un poste de Platform Engineer, parle d'utilisateurs, de métriques et de compromis plutôt que d'outils. « J'ai réduit le temps de création d'un service de trois jours à vingt minutes » vaut plus que « j'ai installé Backstage ».

## À retenir

- Une IDP réduit la charge cognitive des équipes produit en exposant des capacités en libre-service.
- Le golden path est la voie la plus simple et supportée, pas une obligation.
- Backstage est un portail (catalogue, templates, TechDocs), pas la plateforme elle-même.
- Une plateforme se pilote comme un produit : utilisateurs, roadmap, adoption et métriques DORA.
- Team Topologies : l'équipe plateforme vise un mode X-as-a-Service.
