---
title: "Compute, stockage et bases managées : les briques de base du cloud"
description: "Choisir et opérer les briques essentielles : machines virtuelles et groupes autoscalés, stockage objet et sémantique S3, stockage bloc contre fichier, bases de données managées, sauvegardes et restauration."
track: cloud
order: 5
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Choisir une famille et une taille de VM et configurer un groupe autoscalé derrière un load balancer"
  - "Expliquer la sémantique du stockage objet (clés, versioning, cycle de vie, cohérence) et la comparer au bloc et au fichier"
  - "Évaluer ce qu'apporte une base managée et ce qui reste à ta charge"
  - "Concevoir une stratégie de sauvegarde testée : snapshots, PITR, copies hors région"
prerequisites:
  - cloud/03-reseau-cloud
  - cloud/04-iam-cloud
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "Scaleway — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/scaleway/parcours/"
    author: "Stéphane Robert"
  - title: "Amazon S3 — User guide"
    url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html"
  - title: "Amazon EC2 Auto Scaling — User guide"
    url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling.html"
videos:
  - title: "EC2, S3 et RDS expliqués (recherche)"
    url: "https://www.youtube.com/results?search_query=aws+ec2+s3+rds+explication+fran%C3%A7ais"
    lang: fr
  - title: "Block vs file vs object storage (search)"
    url: "https://www.youtube.com/results?search_query=block+vs+file+vs+object+storage+explained"
    lang: en
quiz:
  - q: "Pourquoi un groupe autoscalé doit-il exécuter des instances sans état ?"
    options: ["Pour payer moins cher", "Parce que n'importe quelle instance peut être créée ou détruite à tout moment ; les données doivent vivre ailleurs (base, stockage objet, cache)", "Parce que les disques sont interdits", "Pour activer le multi-région"]
    answer: 1
    explain: "L'autoscaling remplace et retire des instances selon la charge ou leur santé. Toute donnée locale à une instance est perdue avec elle."
  - q: "Dans S3, que se passe-t-il quand on « renomme » un dossier ?"
    options: ["Une opération atomique instantanée", "Il n'y a pas de vrais dossiers : chaque objet est copié vers une nouvelle clé puis supprimé", "Le bucket est recréé", "C'est impossible"]
    answer: 1
    explain: "Le stockage objet est un espace de clés à plat ; les « dossiers » sont des préfixes. Un renommage est une copie plus une suppression par objet, coûteuse sur de gros volumes."
  - q: "Quel stockage choisir pour le disque système et les données d'une base PostgreSQL auto-hébergée sur une VM ?"
    options: ["Stockage objet", "Stockage bloc (EBS, Persistent Disk)", "Stockage fichier partagé NFS", "Un bucket public"]
    answer: 1
    explain: "Une base a besoin d'un périphérique bloc à faible latence avec écritures aléatoires. Le stockage objet ne fournit pas de système de fichiers POSIX ; le NFS ajoute latence et risques de verrouillage."
  - q: "Une sauvegarde qui n'a jamais été restaurée…"
    options: ["Est fiable si le job est vert", "N'est pas une sauvegarde prouvée : seul un test de restauration démontre le RPO et le RTO", "Est inutile", "Est automatiquement vérifiée par le fournisseur"]
    answer: 1
    explain: "Un job réussi ne prouve pas que les données sont cohérentes ni que la restauration tient dans le temps voulu. On planifie des restaurations de test."
---

## Le problème : tout mettre sur une seule VM

Le réflexe du débutant : une grosse VM qui fait tout, l'application, la base et les fichiers envoyés par les utilisateurs. Le jour où elle tombe, tout tombe, et rien ne se scale indépendamment. Le cloud propose des briques spécialisées : du **calcul** jetable, du **stockage** adapté à chaque usage, des **bases** opérées par le fournisseur. Les combiner correctement est le cœur du métier d'ingénieur cloud.

## Les machines virtuelles

### Choisir une instance

Les types d'instances se lisent par **famille**, **génération** et **taille** (ex. AWS `m7g.large` : famille *m* généraliste, génération 7, processeur Graviton *g*, taille *large*).

| Famille | Profil | Usage |
|---|---|---|
| Généraliste (`m`, `e2`/`n2`, `D`) | Équilibre CPU/mémoire | Applications web, la plupart des services |
| Burstable (`t`, `e2-micro`/`small`, `B`) | CPU de base faible + crédits de pointe | Labs, petites charges irrégulières |
| Calcul (`c`) | Beaucoup de CPU | Encodage, calcul, CI |
| Mémoire (`r`, `x`) | Beaucoup de RAM | Bases, caches |
| Accélérées (`g`, `p`) | GPU | IA, rendu (et factures spectaculaires) |

Les processeurs **ARM** (AWS Graviton, Ampere chez Oracle, GCP et Azure) offrent souvent un meilleur rapport prix/performance, à condition que tes images soient multi-architecture.

> [!TIP]
> Les instances *burstable* consomment des crédits CPU. Une charge soutenue les épuise et l'instance est bridée (ou facturée en plus en mode *unlimited*). Elles sont parfaites pour un lab, rarement pour une production chargée.

### Démarrer une instance proprement

- **Image** : une image officielle récente, ou ta golden image Packer.
- **cloud-init** (`user_data`) : configuration au premier démarrage (paquets, utilisateur, service).
- **Rôle IAM** attaché plutôt que des clés.
- **IMDSv2 obligatoire** sur AWS (`http_tokens = "required"`).
- **Pas d'accès SSH ouvert** : Session Manager, IAP ou Azure Bastion.
- **Tags** : `project`, `owner`, `environment`.

### Les groupes autoscalés

Un **groupe autoscalé** (Auto Scaling Group AWS, Managed Instance Group GCP, VM Scale Set Azure) maintient un nombre d'instances identiques à partir d'un **modèle** (*launch template*) :

```text
              Load balancer (health check /healthz)
              ┌─────────┼─────────┐
          relay-1    relay-2    relay-3      ← min 2, désiré 3, max 6
          zone a     zone b     zone a
   politique : maintenir le CPU moyen à 50 %
```

Il apporte trois choses : **auto-réparation** (une instance en échec de health check est remplacée), **répartition multi-zones** et **élasticité** (politiques de suivi de cible, planifiées ou sur métriques). La condition : des instances **sans état**. Les sessions vont dans un cache (Redis), les fichiers dans le stockage objet, les données dans une base.

Une mise à jour se fait en changeant le modèle (nouvelle image) puis en lançant un **remplacement progressif** (*instance refresh*, *rolling update*).

## Le stockage : objet, bloc, fichier

| | Objet | Bloc | Fichier |
|---|---|---|---|
| Exemples | S3, Cloud Storage, Blob, Scaleway Object Storage | EBS, Persistent Disk, Managed Disks, Block Storage | EFS, Filestore, Azure Files |
| Accès | API HTTP (PUT/GET par clé) | Disque monté par **une** VM (en général) | NFS/SMB partagé par plusieurs VM |
| Portée | Régionale (ou multi-région) | Zonale | Régionale ou zonale |
| Taille | Quasi illimitée | Fixée, extensible | Élastique |
| Usage | Fichiers utilisateurs, sauvegardes, artefacts, sites statiques, data lake | Disque système, bases auto-hébergées | Répertoires partagés, applications historiques |
| Prix au Go | Le plus faible | Moyen | Le plus élevé |

### La sémantique S3, devenue un standard

L'API S3 est implémentée par presque tous les fournisseurs (Scaleway, OVHcloud, Outscale, MinIO…). Ses règles :

- **Bucket** : nom unique au niveau mondial chez AWS, rattaché à une région.
- **Objet** : une **clé** (`uploads/2026/12/photo.jpg`) et des octets, immuables : on remplace, on ne modifie pas en place. Les « dossiers » ne sont que des préfixes.
- **Cohérence** : S3 offre une cohérence forte en lecture après écriture ; vérifie la garantie exacte chez les autres implémentations.
- **Versioning** : chaque écrasement ou suppression conserve la version précédente. Indispensable contre les erreurs et les rançongiciels.
- **Cycle de vie** : transitions vers des classes moins chères (accès peu fréquent, archive) et expiration automatique.
- **Classes de stockage** : standard, accès peu fréquent, archive. L'archive est très peu chère au stockage mais facture la récupération et impose un délai.
- **Sécurité** : blocage de l'accès public activé par défaut sur les nouveaux buckets AWS, chiffrement côté serveur par défaut, politiques de bucket, URL présignées pour un accès temporaire.

```bash
aws s3api put-bucket-versioning --bucket relay-assets-lab --versioning-configuration Status=Enabled
aws s3 cp ./logo.png s3://relay-assets-lab/static/logo.png
aws s3 presign s3://relay-assets-lab/static/logo.png --expires-in 300
```

> [!WARNING]
> Avec le versioning, un `aws s3 rm` ne libère pas l'espace : il pose un marqueur de suppression et la version reste facturée. Ajoute une règle de cycle de vie qui expire les versions non courantes après N jours.

## Les bases de données managées

Une base managée (RDS, Cloud SQL, Azure Database for PostgreSQL, Scaleway Managed Database) prend en charge l'installation, les correctifs, les sauvegardes automatiques, la réplication et la bascule.

| Le fournisseur gère | Tu restes responsable de |
|---|---|
| OS, moteur, correctifs (dans ta fenêtre de maintenance) | Le schéma, les index, les requêtes lentes |
| Sauvegardes automatiques et PITR | La durée de rétention et les tests de restauration |
| Réplica de secours multi-AZ et bascule | L'activation du multi-AZ (option payante) |
| Supervision de base | Les accès réseau (sous-réseau privé, security group) |
| Chiffrement au repos (si activé) | Les utilisateurs, les mots de passe, le TLS côté client |

Les variantes : **réplicas de lecture** pour soulager la base principale, **bases distribuées** (Aurora, AlloyDB, Spanner) pour des besoins de disponibilité ou d'échelle supérieurs, et bases **NoSQL** managées (DynamoDB, Firestore, Cosmos DB) pour d'autres modèles de données.

> [!TIP]
> Une base managée coûte plus cher qu'une VM équivalente sur la facture, mais beaucoup moins en heures d'astreinte. Pour une petite équipe, c'est presque toujours le bon choix.

## Sauvegardes et restauration

| Mécanisme | Ce qu'il protège | Limite |
|---|---|---|
| Snapshot de disque | État d'un volume à un instant | Cohérence applicative non garantie sans arrêt ou gel des écritures |
| Sauvegarde automatique + **PITR** (*point-in-time recovery*) | Restaurer une base à la seconde près dans la fenêtre de rétention | Restaure dans une **nouvelle** instance, à rebrancher |
| Dump logique (`pg_dump`) | Données portables, indépendantes du fournisseur | Long sur de gros volumes |
| Versioning objet | Écrasement ou suppression d'objets | Ne protège pas d'une suppression du bucket par un administrateur compromis |
| Copie inter-région ou inter-compte | Perte d'une région, compromission du compte | Coût de stockage et de transfert |

La règle **3-2-1** reste valable : trois copies, sur deux supports, dont une hors site (autre région **et** autre compte, idéalement avec verrouillage contre la suppression : *Object Lock*, coffres de sauvegarde immuables).

> [!IMPORTANT]
> Planifie une **restauration de test** régulière et mesure sa durée. C'est elle qui prouve ton RPO (perte de données maximale) et ton RTO (durée d'interruption), notions détaillées dans la leçon sur l'architecture résiliente.

## Assembler les briques pour relay

```text
  Load balancer ──▶ groupe autoscalé relay (2+ instances, 2 zones, sans état)
                         │                     │
                         ▼                     ▼
          PostgreSQL managé multi-AZ     Bucket S3 versionné (pièces jointes, exports)
          PITR 7 jours + copie hors région   cycle de vie : archive à 90 j
```

## À retenir

- Choisis les instances par famille et taille, démarre-les avec cloud-init, un rôle IAM et IMDSv2, sans SSH ouvert.
- Les groupes autoscalés exigent des instances sans état : sessions, fichiers et données vivent ailleurs.
- Objet pour les fichiers et sauvegardes (API S3 universelle), bloc pour les disques de VM et de bases, fichier pour le partage.
- Une base managée délègue l'exploitation, pas la responsabilité des données ni des accès.
- Une sauvegarde n'existe que si sa restauration a été testée ; garde une copie hors région et hors compte.
