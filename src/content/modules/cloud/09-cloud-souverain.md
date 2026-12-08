---
title: "Cloud souverain : SecNumCloud, Cloud Act, RGPD et nLPD, acteurs français et suisses"
description: "Les enjeux de souveraineté en France et en Suisse : Cloud Act, RGPD et nLPD, SecNumCloud, offres d'OVHcloud, Scaleway, Outscale, Infomaniak et Exoscale, et l'impact pour un DevOps."
track: cloud
order: 9
kind: lesson
level: avance
duration: 35
objectives:
  - "Expliquer en quoi le Cloud Act pose problème pour certaines données hébergées en Europe"
  - "Décrire ce qu'exige la qualification SecNumCloud et dans quels cas elle est demandée"
  - "Situer les principaux fournisseurs français et suisses et leurs offres"
  - "Adapter une architecture et un outillage IaC à un cloud souverain"
prerequisites:
  - cloud/01-cloud-fondamentaux
  - cloud/04-iam-cloud
sources:
  - title: "Outscale — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/outscale/parcours/"
    author: "Stéphane Robert"
  - title: "Scaleway — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/scaleway/parcours/"
    author: "Stéphane Robert"
  - title: "ANSSI — Produits et services qualifiés (dont SecNumCloud)"
    url: "https://cyber.gouv.fr/produits-services-qualifies"
  - title: "CNIL — Transferts de données hors de l'UE"
    url: "https://www.cnil.fr/fr/transferer-des-donnees-hors-de-lue"
  - title: "PFPDT — Préposé fédéral à la protection des données (Suisse)"
    url: "https://www.edoeb.admin.ch/"
videos:
  - title: "Cloud souverain et SecNumCloud (recherche)"
    url: "https://www.youtube.com/results?search_query=cloud+souverain+secnumcloud+cloud+act"
    lang: fr
  - title: "OVHcloud, Scaleway, Outscale (recherche)"
    url: "https://www.youtube.com/results?search_query=ovhcloud+scaleway+outscale+cloud+souverain+comparatif"
    lang: fr
quiz:
  - q: "Pourquoi héberger des données dans une région européenne d'un fournisseur américain ne suffit-il pas toujours ?"
    options: ["Les datacenters européens sont moins fiables", "Le droit américain (Cloud Act, FISA) peut contraindre une entreprise américaine à fournir des données qu'elle contrôle, où qu'elles soient stockées", "Le RGPD interdit les fournisseurs américains", "Les prix sont différents"]
    answer: 1
    explain: "La localisation physique ne suffit pas : c'est le contrôle juridique du fournisseur qui compte. D'où les critères d'immunité aux lois extra-européennes de SecNumCloud."
  - q: "Qui délivre la qualification SecNumCloud ?"
    options: ["La CNIL", "L'ANSSI", "La Commission européenne", "Le fournisseur lui-même"]
    answer: 1
    explain: "SecNumCloud est un référentiel de l'ANSSI. La qualification est délivrée après évaluation par un centre agréé, pour une offre précise et non pour tout le catalogue d'un fournisseur."
  - q: "Un fournisseur affiche « hébergé en France ». Qu'est-ce que cela garantit ?"
    options: ["La qualification SecNumCloud", "Seulement la localisation des données : ni l'immunité juridique, ni un niveau de sécurité qualifié", "La conformité RGPD automatique", "L'absence de sous-traitants"]
    answer: 1
    explain: "La localisation est un critère parmi d'autres. Pour des données sensibles, on vérifie la qualification de l'offre précise, la nationalité et le contrôle du fournisseur, et ses sous-traitants."
  - q: "Quelle loi encadre la protection des données personnelles en Suisse depuis septembre 2023 ?"
    options: ["Le RGPD directement", "La nouvelle loi fédérale sur la protection des données (nLPD)", "Le Cloud Act", "SecNumCloud"]
    answer: 1
    explain: "La nLPD, révisée et proche du RGPD, est entrée en vigueur le 1er septembre 2023. Le préposé fédéral (PFPDT) en assure la surveillance."
---

## Le problème : qui peut lire tes données ?

Un hôpital, une collectivité, un industriel de la défense ou une banque te demande : « où sont nos données, et qui peut y accéder ? ». Répondre « dans la région Paris d'AWS » n'est que la moitié de la réponse. Le **cloud souverain** désigne des offres qui garantissent que les données restent sous la juridiction et le contrôle d'acteurs européens (ou suisses), y compris face à des demandes d'autorités étrangères. Pour un ingénieur DevOps en France ou en Suisse, c'est un sujet très concret : il conditionne le choix du fournisseur, l'architecture et une partie des offres d'emploi.

## Le cadre juridique en quatre textes

### Le Cloud Act (États-Unis, 2018)

Le *Clarifying Lawful Overseas Use of Data Act* permet aux autorités américaines d'exiger d'un fournisseur soumis au droit américain les données qu'il contrôle, **même stockées hors des États-Unis**. D'autres textes (comme la section 702 de FISA) autorisent la surveillance à des fins de renseignement. Une filiale européenne d'un groupe américain reste potentiellement concernée.

### Le RGPD (Union européenne)

Il encadre le traitement des données personnelles et leurs **transferts hors de l'UE**. Après l'annulation des accords précédents par la Cour de justice de l'UE (arrêt *Schrems II*, 2020), un nouveau cadre UE-États-Unis (*Data Privacy Framework*) a été adopté en 2023. Sa solidité juridique fait débat ; les organisations prudentes réduisent leur exposition plutôt que de s'y fier entièrement.

### La nLPD (Suisse)

La nouvelle loi fédérale sur la protection des données est en vigueur depuis le **1er septembre 2023**. Proche du RGPD (registre des traitements, analyse d'impact, notification des violations, privacy by design), elle est surveillée par le **PFPDT**. La Suisse et l'UE se reconnaissent mutuellement un niveau de protection adéquat, ce qui facilite les échanges.

### Les règles sectorielles

- **HDS** (France) : certification obligatoire pour héberger des données de santé, dont le référentiel récent renforce les exigences de localisation en Europe.
- **DORA** (UE, *Digital Operational Resilience Act*, applicable depuis 2025) : résilience opérationnelle et maîtrise des prestataires TIC dans la finance. Rien à voir avec les métriques DORA du DevOps, malgré le même acronyme.
- **NIS 2** : obligations de cybersécurité étendues à de nombreux secteurs.
- Côté suisse, la **FINMA** encadre l'externalisation dans la finance.

## SecNumCloud : la qualification de l'ANSSI

**SecNumCloud** est un référentiel de l'ANSSI qui qualifie une **offre** de cloud (IaaS, PaaS, CaaS ou SaaS) sur deux axes :

1. **Sécurité** : plusieurs centaines d'exigences (gestion des accès, chiffrement, journalisation, sécurité physique, gestion des incidents, personnel), vérifiées par un audit.
2. **Immunité aux lois extra-européennes** (depuis la version 3.2 du référentiel) : siège et données dans l'UE, support et exploitation depuis l'UE, et des limites strictes à la part du capital détenue par des acteurs extra-européens.

Points clés :

- La qualification porte sur **une offre précise** et un périmètre, pas sur tout un fournisseur. « Le fournisseur X est SecNumCloud » est souvent faux : « l'offre Y de X est qualifiée » est la bonne formulation.
- La liste des offres qualifiées est publiée et tenue à jour par l'ANSSI : c'est **la** référence à consulter, les plaquettes commerciales ne suffisent pas.
- La doctrine de l'État (« cloud au centre ») et la loi SREN de 2024 imposent, pour les données sensibles des administrations, des offres répondant à ces critères de sécurité et d'immunité.

> [!NOTE]
> Une offre peut être « en cours de qualification » pendant longtemps. Pour un projet soumis à obligation, seule la qualification obtenue compte.

## Les acteurs à connaître

| Fournisseur | Pays | Points forts | À savoir |
|---|---|---|---|
| **OVHcloud** | France | Plus grand cloud européen, Public Cloud (OpenStack), Bare Metal, Managed Kubernetes, stockage S3 compatible | Certaines offres (cloud privé, bare metal) qualifiées SecNumCloud |
| **Scaleway** (groupe Iliad) | France | Catalogue moderne et peu cher : Instances, Kapsule, Serverless, Object Storage, bases managées, GPU | Datacenters en France, Pays-Bas, Pologne ; vérifie le statut des qualifications de l'offre visée |
| **3DS Outscale** (Dassault Systèmes) | France | Pionnier de la qualification SecNumCloud en IaaS, API proche de celle d'EC2 | Cible secteur public, défense, industrie |
| **Cloud Temple** | France | Offres qualifiées orientées secteur public et santé | Plus orienté cloud privé et IaaS |
| **Infomaniak** | Suisse | Public Cloud (OpenStack), Kubernetes, stockage, forte image éthique et écologique | Datacenters en Suisse, droit suisse |
| **Exoscale** (groupe A1 Digital) | Suisse / Autriche | Cloud simple : instances, SKS (Kubernetes), stockage objet, DBaaS | Zones à Genève, Zurich et dans plusieurs pays européens |
| **Swisscom** | Suisse | Cloud d'entreprise, secteurs régulés | Orienté grands comptes |

Les offres **de confiance hybrides** associent un industriel européen et la technologie d'un hyperscaler : **S3NS** (Thales et Google Cloud), **Bleu** (Orange, Capgemini et Microsoft). Elles visent la qualification SecNumCloud ; leur statut évolue, consulte la liste ANSSI. Par ailleurs, AWS, Azure et Google Cloud ont des régions en France et en Suisse, et AWS a annoncé un « European Sovereign Cloud » opéré dans l'UE : localisation et contrôle opérationnel améliorés, sans pour autant lever la question du droit américain pour un groupe américain.

## Ce qui change pour toi, ingénieur DevOps

### Le catalogue est plus court

Les clouds européens couvrent très bien l'essentiel (VM, Kubernetes, stockage objet, bases PostgreSQL et MySQL, load balancers, DNS) mais proposent moins de services haut niveau propriétaires. Conséquence : tu construis davantage avec des **briques open source** (PostgreSQL, Redis, Kafka, Prometheus, Vault, Keycloak) sur Kubernetes. C'est aussi un atout : moins d'enfermement, plus de portabilité.

### L'outillage IaC est le même

Tous ont un provider Terraform/OpenTofu officiel :

```hcl
terraform {
  required_providers {
    ovh       = { source = "ovh/ovh" }
    scaleway  = { source = "scaleway/scaleway" }
    outscale  = { source = "outscale/outscale" }
    exoscale  = { source = "exoscale/exoscale" }
    openstack = { source = "terraform-provider-openstack/openstack" } # OVHcloud Public Cloud, Infomaniak
  }
}
```

Et leur stockage objet parle l'API **S3** : le backend `s3` de Terraform, `aws s3`, `rclone` ou les SDK fonctionnent en changeant l'endpoint.

```bash
aws s3 ls --endpoint-url https://s3.fr-par.scw.cloud --profile scaleway
```

### L'architecture doit être portable

Pour garder la possibilité de changer de fournisseur (ou de répondre à un appel d'offres souverain) :

- **Conteneurs et Kubernetes** comme couche d'abstraction du calcul.
- **Stockage objet via l'API S3** et bases **PostgreSQL** standard.
- **Modules Terraform par fournisseur** derrière une interface commune (mêmes variables, mêmes outputs).
- **Identité** dans un IdP maîtrisé (Keycloak, ou l'IdP de l'entreprise) fédéré vers chaque cloud.
- **Observabilité** open source (Prometheus, Grafana, Loki, OpenTelemetry) plutôt que l'outil propriétaire du fournisseur.

> [!TIP]
> Le lab de cette piste utilise AWS, mais tu peux le refaire sur Scaleway avec `scaleway_instance_server`, `scaleway_vpc_private_network` et `scaleway_object_bucket` : c'est un excellent exercice de portabilité, et une ligne qui parle aux recruteurs français.

## Le marché de l'emploi

En France, la souveraineté pèse fortement dans le **secteur public**, la **défense**, la **santé**, l'**énergie** et une partie de la **finance**. Les ESN et intégrateurs qui répondent à ces marchés recherchent des profils capables d'opérer Kubernetes, Terraform et des briques open source sur OVHcloud, Outscale, Scaleway ou des offres qualifiées. En Suisse, banques, assurances, administrations et santé privilégient souvent des hébergements en Suisse (Infomaniak, Exoscale, Swisscom, ou les régions suisses des hyperscalers) avec une forte attention à la nLPD et aux exigences FINMA.

Dans un entretien, savoir expliquer la différence entre **localisation**, **contrôle juridique** et **qualification**, et citer la liste ANSSI comme source de vérité, fait une vraie différence.

## À retenir

- La localisation des données ne suffit pas : le contrôle juridique du fournisseur (Cloud Act, FISA) compte autant.
- SecNumCloud (ANSSI) qualifie une offre précise sur la sécurité et l'immunité aux lois extra-européennes ; la liste officielle fait foi.
- RGPD dans l'UE, nLPD en Suisse depuis 2023, plus des règles sectorielles (HDS, DORA, NIS 2, FINMA).
- OVHcloud, Scaleway, Outscale, Cloud Temple en France ; Infomaniak, Exoscale, Swisscom en Suisse : tous pilotables en Terraform, avec stockage compatible S3.
- Conteneurs, PostgreSQL, API S3 et modules Terraform par fournisseur gardent ton architecture portable.
