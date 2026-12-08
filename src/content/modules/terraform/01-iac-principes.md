---
title: "L'Infrastructure as Code : principes et paysage des outils"
description: "Pourquoi décrire son infrastructure en code : déclaratif contre impératif, idempotence, drift, infrastructure immuable, et panorama Terraform, OpenTofu, Pulumi, CloudFormation, Crossplane."
track: terraform
order: 1
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Expliquer les problèmes que l'IaC résout par rapport à la console et aux scripts"
  - "Distinguer approche déclarative et impérative, provisionnement et configuration"
  - "Définir idempotence, drift et infrastructure immuable avec un exemple"
  - "Situer Terraform, OpenTofu, Pulumi, CloudFormation et Crossplane les uns par rapport aux autres"
prerequisites:
  - demarrer/01-culture-devops
sources:
  - title: "Infrastructure as Code — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/parcours/"
    author: "Stéphane Robert"
  - title: "OpenTofu — présentation et différences avec Terraform"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/opentofu/"
    author: "Stéphane Robert"
  - title: "Terraform — What is Infrastructure as Code?"
    url: "https://developer.hashicorp.com/terraform/tutorials/aws-get-started/infrastructure-as-code"
  - title: "OpenTofu — documentation officielle"
    url: "https://opentofu.org/docs/"
videos:
  - title: "Infrastructure as Code, c'est quoi ? (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+infrastructure+as+code+terraform"
    channel: "Xavki"
    lang: fr
  - title: "Infrastructure as Code explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+infrastructure+as+code+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Un collègue a ouvert un port dans la console cloud sans passer par le code. Comment s'appelle cet écart entre le code et la réalité ?"
    options: ["Un rollback", "Le drift", "Une dérive de version", "Un état immuable"]
    answer: 1
    explain: "Le drift est l'écart entre l'état décrit dans le code et l'état réel. Un plan Terraform le révèle en proposant de remettre la ressource conforme au code."
  - q: "Lancer deux fois de suite le même `terraform apply` sans rien changer doit…"
    options: ["Créer les ressources en double", "Échouer car elles existent déjà", "Ne rien modifier : c'est l'idempotence", "Détruire puis recréer chaque ressource"]
    answer: 2
    explain: "Un outil déclaratif compare l'état désiré à l'état réel et n'agit que sur la différence. Une deuxième exécution sans changement donne « No changes »."
  - q: "Pourquoi OpenTofu existe-t-il ?"
    options: ["HashiCorp a abandonné Terraform", "Terraform est passé sous licence BUSL en 2023, la communauté a forké la dernière version MPL", "C'est la version cloud payante de Terraform", "C'est un outil de configuration comme Ansible"]
    answer: 1
    explain: "En août 2023, HashiCorp a passé Terraform sous Business Source License. OpenTofu est le fork open source (MPL 2.0) hébergé par la Linux Foundation, compatible avec le langage et les providers."
  - q: "Quel outil illustre le mieux l'approche « l'infrastructure est réconciliée en continu par un contrôleur Kubernetes » ?"
    options: ["CloudFormation", "Pulumi", "Crossplane", "Packer"]
    answer: 2
    explain: "Crossplane décrit l'infrastructure comme des ressources Kubernetes et des contrôleurs réconcilient en boucle, à la manière de GitOps. Terraform, lui, agit seulement quand on lance un apply."
---

## Le problème : l'infrastructure faite à la main

Imagine une équipe qui crée ses serveurs dans la console web d'un cloud. Au début, c'est rapide. Six mois plus tard :

- personne ne sait exactement quelles règles de pare-feu sont ouvertes, ni pourquoi ;
- l'environnement de recette ne ressemble plus à la production, donc un bug n'apparaît qu'en prod ;
- recréer la plateforme après un incident prend des jours, avec un wiki obsolète comme seule aide ;
- l'auditeur demande qui a modifié le groupe de sécurité le 12 mars : aucune trace.

On appelle ce résultat des **serveurs flocons de neige** : chacun est unique, et personne n'ose y toucher. L'**Infrastructure as Code** (IaC) répond à ce problème en appliquant à l'infrastructure les méthodes du développement logiciel : fichiers texte versionnés dans Git, revue par pull request, tests et exécution automatisée.

> [!IMPORTANT]
> Avec l'IaC, **le dépôt Git devient la source de vérité**. Une modification qui ne passe pas par le code est une anomalie à corriger, pas un raccourci.

## Déclaratif contre impératif

Il existe deux façons de piloter une infrastructure.

**Impératif** : tu écris la suite d'actions à exécuter.

```bash
# Script impératif : il décrit des ÉTAPES
aws ec2 create-security-group --group-name web --description "web"
aws ec2 authorize-security-group-ingress --group-name web --protocol tcp --port 443 --cidr 0.0.0.0/0
```

Relance ce script : la première commande échoue car le groupe existe déjà. Pour le rendre rejouable, il faudrait tester chaque cas (« existe-t-il ? a-t-il la bonne règle ? »). C'est vite ingérable.

**Déclaratif** : tu décris l'état final voulu, l'outil calcule les actions.

```hcl
resource "aws_security_group" "web" {
  name        = "web"
  description = "web"
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.web.id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}
```

Terraform compare ce fichier à ce qui existe réellement, puis crée, modifie ou supprime **uniquement ce qui diffère**. C'est le modèle de toute la piste.

| | Impératif | Déclaratif |
|---|---|---|
| Ce que tu écris | Les étapes | L'état final |
| Rejouer | Risqué, il faut gérer chaque cas | Sans danger, rien ne bouge si tout est conforme |
| Ordre des opérations | À toi de le gérer | Calculé via un graphe de dépendances |
| Exemples | Scripts Bash, CLI cloud, SDK | Terraform, OpenTofu, CloudFormation, Kubernetes |

## Trois notions à maîtriser

### Idempotence

Une opération est **idempotente** si l'exécuter une ou dix fois donne le même résultat. `terraform apply` lancé deux fois de suite doit répondre la seconde fois : `No changes. Your infrastructure matches the configuration.` Si ce n'est pas le cas, ton code a un problème (une valeur générée à chaque exécution, par exemple un horodatage).

### Drift

Le **drift** (dérive) est l'écart entre le code et la réalité. Il naît d'un clic dans la console, d'un script lancé à la main ou d'un service cloud qui modifie une ressource lui-même. Le `plan` le détecte : il propose de remettre la ressource conforme au code. Une bonne pratique consiste à lancer un plan planifié chaque nuit en CI et à alerter s'il n'est pas vide.

### Infrastructure immuable

Dans le modèle **mutable**, on modifie les serveurs existants (mise à jour de paquets, changement de config). Dans le modèle **immuable**, on ne modifie jamais un serveur en place : on construit une nouvelle image, on crée de nouvelles instances et on détruit les anciennes. Avantages : aucune dérive possible, rollback trivial (on redéploie l'image précédente), environnements identiques. C'est la logique des conteneurs, et celle de Packer, que tu verras en fin de piste.

## Provisionnement et gestion de configuration

Deux familles d'outils se complètent :

- le **provisionnement** crée les ressources : réseaux, VM, bases managées, buckets, DNS, comptes IAM. C'est le domaine de Terraform et OpenTofu ;
- la **gestion de configuration** installe et configure ce qui tourne **dans** les machines : paquets, fichiers, services. C'est le domaine d'Ansible.

```text
  Terraform / OpenTofu           Ansible                 Application
  ─────────────────────   ─▶   ─────────────────   ─▶   ─────────────
  VPC, sous-réseaux,           paquets, utilisateurs,    relay tourne
  VM, DNS, bucket, IAM         fichiers, systemd         sur le port 8080
```

> [!TIP]
> Avec des images immuables (Packer) ou des conteneurs, la part de gestion de configuration diminue fortement : l'image arrive déjà prête, et Terraform se contente de la déployer.

## Le paysage des outils

| Outil | Langage | Périmètre | Modèle |
|---|---|---|---|
| **Terraform** | HCL | Multi-cloud, des milliers de providers | Déclaratif, state, exécution à la demande |
| **OpenTofu** | HCL (compatible) | Identique à Terraform | Fork open source, Linux Foundation |
| **Pulumi** | TypeScript, Python, Go, C#… | Multi-cloud | Déclaratif écrit dans un langage généraliste |
| **CloudFormation** | YAML / JSON | AWS uniquement | Service managé, state géré par AWS |
| **Bicep / ARM** | Bicep | Azure uniquement | Équivalent Azure de CloudFormation |
| **Crossplane** | YAML (CRD Kubernetes) | Multi-cloud | Contrôleurs Kubernetes qui réconcilient en continu |

### Terraform et le changement de licence

Terraform, créé par HashiCorp en 2014, est devenu le standard de fait. En **août 2023**, HashiCorp a remplacé la licence open source MPL 2.0 par la **Business Source License (BUSL 1.1)**. Elle interdit notamment de proposer un produit concurrent fondé sur Terraform. Pour toi, utilisateur, rien ne change en pratique : tu peux toujours utiliser Terraform gratuitement pour ton infrastructure. HashiCorp a depuis été racheté par IBM.

### OpenTofu, le fork communautaire

En réaction, plusieurs entreprises ont forké la dernière version MPL : **OpenTofu**, hébergé par la Linux Foundation. Il lit les mêmes fichiers `.tf`, utilise les mêmes providers et le même format de state. La commande change simplement de nom :

```bash
terraform init && terraform plan     # Terraform
tofu init && tofu plan               # OpenTofu, mêmes fichiers
```

Les deux projets divergent désormais sur certaines fonctionnalités (OpenTofu a par exemple ajouté le chiffrement natif du state). Dans cette piste, chaque commande `terraform` a son équivalent `tofu`, et les exemples fonctionnent avec les deux.

> [!NOTE]
> En entretien en France ou en Suisse, on te demandera « Terraform ». Savoir expliquer la différence de licence et la compatibilité avec OpenTofu montre que tu suis l'écosystème.

### Pulumi, CloudFormation, Crossplane

- **Pulumi** plaît aux équipes de développeurs : boucles, classes et tests unitaires dans leur langage habituel. Le revers : plus de liberté, donc plus de façons d'écrire du code difficile à relire.
- **CloudFormation** est intégré à AWS : pas de state à gérer, mais on reste enfermé chez un seul fournisseur.
- **Crossplane** transforme Kubernetes en plan de contrôle d'infrastructure : une ressource `Bucket` dans le cluster crée un vrai bucket, et un contrôleur corrige le drift en continu. Il s'intègre bien à une démarche GitOps et de platform engineering.

## Les pièges classiques

> [!WARNING]
> - **Mélanger console et code** : chaque clic manuel crée du drift. Fixe une règle d'équipe : lecture seule dans la console en production.
> - **Tout mettre dans un seul projet** : un plan qui touche 800 ressources est lent et dangereux. On découpe par domaine et par environnement.
> - **Versionner des secrets** : mots de passe et clés n'ont rien à faire dans Git, ni en clair dans le code.

## À retenir

- L'IaC rend l'infrastructure reproductible, révisable et auditable : Git devient la source de vérité.
- Déclaratif : tu décris l'état final, l'outil calcule les actions. Rejouer est sans danger (idempotence).
- Le drift est l'écart entre code et réalité ; le `plan` le révèle.
- Infrastructure immuable : on remplace au lieu de modifier.
- Terraform (BUSL) et OpenTofu (MPL, Linux Foundation) partagent langage, providers et workflow : `terraform` et `tofu` sont interchangeables dans cette piste.
