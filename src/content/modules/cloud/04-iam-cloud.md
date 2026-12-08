---
title: "IAM dans le cloud : identités, rôles, politiques et moindre privilège"
description: "Maîtriser la gestion des identités et des accès dans le cloud : utilisateurs, groupes, rôles, politiques JSON, assume role, fédération OIDC, comptes de service, et outils d'analyse pour atteindre le moindre privilège."
track: cloud
order: 4
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Distinguer utilisateurs, groupes, rôles et comptes de service, et choisir le bon pour chaque cas"
  - "Lire et écrire une politique IAM AWS en connaissant l'ordre d'évaluation"
  - "Expliquer assume role et la fédération OIDC pour supprimer les clés longue durée"
  - "Appliquer le moindre privilège avec les analyseurs d'accès et les garde-fous d'organisation"
prerequisites:
  - cloud/02-comptes-gratuits
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "AWS IAM — Policy evaluation logic"
    url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html"
  - title: "Google Cloud — IAM overview"
    url: "https://cloud.google.com/iam/docs/overview"
  - title: "AWS Well-Architected — Security pillar"
    url: "https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html"
videos:
  - title: "AWS IAM expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=aws+iam+roles+policies+explication"
    lang: fr
  - title: "AWS IAM tutorial (search)"
    url: "https://www.youtube.com/results?search_query=aws+iam+roles+policies+tutorial"
    lang: en
quiz:
  - q: "Une politique d'identité autorise s3:DeleteObject, une SCP de l'organisation le refuse explicitement. Résultat ?"
    options: ["Autorisé, la politique d'identité est plus spécifique", "Refusé : un refus explicite l'emporte toujours", "Autorisé une fois par jour", "Cela dépend de la région"]
    answer: 1
    explain: "Dans l'évaluation AWS, un Deny explicite où qu'il soit (SCP, politique de ressource, permission boundary, identité) l'emporte sur tout Allow."
  - q: "Une application sur EC2 doit lire un bucket S3. Quelle est la bonne approche ?"
    options: ["Créer un utilisateur IAM et copier ses clés dans l'instance", "Attacher un rôle IAM à l'instance (instance profile) avec une politique limitée au bucket", "Utiliser les clés du root", "Rendre le bucket public"]
    answer: 1
    explain: "Le rôle fournit des identifiants temporaires renouvelés automatiquement via le service de métadonnées. Aucune clé n'est stockée, rien ne peut fuiter dans un dépôt."
  - q: "Que se passe-t-il lors d'un `sts:AssumeRoleWithWebIdentity` depuis GitHub Actions ?"
    options: ["GitHub envoie un mot de passe à AWS", "Le job présente un jeton OIDC signé ; AWS vérifie l'émetteur et les conditions de la politique de confiance, puis renvoie des identifiants temporaires", "AWS crée un utilisateur IAM pour GitHub", "Le jeton GitHub est stocké dans IAM"]
    answer: 1
    explain: "C'est une fédération : AWS fait confiance à l'émetteur OIDC de GitHub et à des conditions sur les claims (dépôt, branche, environnement). Aucun secret partagé n'existe."
  - q: "À quoi sert IAM Access Analyzer (ou le Policy Analyzer de GCP) ?"
    options: ["À créer des utilisateurs", "À détecter les ressources partagées hors de ta zone de confiance et à proposer des politiques réduites aux accès réellement utilisés", "À chiffrer les données", "À surveiller le CPU"]
    answer: 1
    explain: "Ces outils raisonnent sur les politiques et sur l'activité journalisée pour signaler les accès externes et les permissions inutilisées : la base d'une démarche de moindre privilège."
---

## Le problème : « on a mis AdministratorAccess pour que ça marche »

Une CI qui a les droits administrateur, une clé d'accès vieille de trois ans sur le poste d'un ancien stagiaire, un bucket partagé avec « tout utilisateur authentifié »… L'IAM (*Identity and Access Management*) est la **première ligne de défense** du cloud, car tout passe par l'API, et donc par une question : **qui** a le droit de faire **quoi** sur **quelle ressource**, et **dans quelles conditions** ?

## Les identités

| Identité | Ce que c'est | Identifiants | Usage |
|---|---|---|---|
| **Utilisateur** | Une personne (ou historiquement une appli) | Mot de passe + MFA, ou clés d'accès longue durée | À limiter : préférer la fédération SSO |
| **Groupe** | Ensemble d'utilisateurs | Aucun | Attribuer des droits par fonction |
| **Rôle** | Identité **sans identifiant propre**, endossée temporairement | Identifiants temporaires (STS) | Applications, CI, accès entre comptes, humains fédérés |
| **Compte de service** (GCP, Kubernetes) | Identité pour une charge de travail | Identité attachée à la ressource, ou fédération | Applications, VM, pods |
| **Identité managée** (Azure) | Équivalent Azure d'un rôle attaché à une ressource | Gérée par Azure | VM, fonctions, conteneurs |

> [!IMPORTANT]
> Règle d'or : **pas d'identifiant longue durée** quand une alternative temporaire existe. Les humains passent par le SSO (IAM Identity Center, Google Workspace, Entra ID), les machines par des rôles attachés ou la fédération.

## Les politiques AWS

Une politique est un document JSON composé d'**instructions** :

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "LireLeBucketRelay",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:ListBucket"],
      "Resource": [
        "arn:aws:s3:::relay-assets-prod",
        "arn:aws:s3:::relay-assets-prod/*"
      ],
      "Condition": {
        "StringEquals": { "aws:PrincipalTag/team": "relay" }
      }
    }
  ]
}
```

- **Effect** : `Allow` ou `Deny` ;
- **Action** : les appels d'API (`service:Action`), jokers possibles (`s3:Get*`) ;
- **Resource** : les ARN ciblés (`ListBucket` porte sur le bucket, `GetObject` sur les objets) ;
- **Condition** : contexte (tags, IP source, MFA, région, VPC endpoint…).

### Où vivent les politiques

| Type | Attaché à | Rôle |
|---|---|---|
| Politique d'identité (managée ou en ligne) | Utilisateur, groupe, rôle | Ce que l'identité **peut** faire |
| Politique de ressource | Bucket S3, clé KMS, file SQS… | **Qui** peut accéder à la ressource, y compris d'autres comptes |
| Politique de confiance | Rôle | Qui peut **endosser** le rôle |
| Permission boundary | Utilisateur ou rôle | Plafond des droits délégués |
| SCP / RCP | Compte ou unité d'organisation | Garde-fou global de l'organisation |

### L'ordre d'évaluation

```text
 1. Un Deny explicite quelque part ?          ──▶ REFUSÉ
 2. SCP de l'organisation autorise ?           non ─▶ REFUSÉ
 3. Permission boundary autorise ?             non ─▶ REFUSÉ
 4. Politique d'identité OU de ressource autorise ? oui ─▶ AUTORISÉ
 5. Sinon                                      ──▶ REFUSÉ (refus implicite)
```

Tout est refusé par défaut, un `Allow` ouvre, un `Deny` explicite ferme définitivement. (La logique exacte est plus fine pour l'accès entre comptes : il faut alors l'accord des deux côtés.)

En Terraform, écris les politiques avec la data source `aws_iam_policy_document` plutôt qu'avec du JSON en chaîne : syntaxe vérifiée, composition plus facile.

```hcl
data "aws_iam_policy_document" "relay_read" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.assets.arn}/*"]
  }
}

resource "aws_iam_policy" "relay_read" {
  name   = "relay-read-assets"
  policy = data.aws_iam_policy_document.relay_read.json
}
```

## Les rôles et assume role

Un rôle a deux politiques : la **politique de confiance** (qui peut l'endosser) et les **politiques de permissions** (ce qu'il permet). L'appel `sts:AssumeRole` renvoie des identifiants temporaires (de 15 minutes à quelques heures).

```bash
aws sts assume-role \
  --role-arn arn:aws:iam::222222222222:role/ReadOnlyAudit \
  --role-session-name audit-$(whoami)
```

Plus simplement, dans `~/.aws/config` :

```text
[profile audit-prod]
role_arn       = arn:aws:iam::222222222222:role/ReadOnlyAudit
source_profile = lab
mfa_serial     = arn:aws:iam::111111111111:mfa/moi
```

Cas d'usage :

- **Rôle d'instance, de tâche ECS, de fonction Lambda** : la ressource obtient des identifiants via le service de métadonnées. Exige **IMDSv2** sur EC2 (`http_tokens = "required"`), qui protège contre les attaques SSRF.
- **Accès entre comptes** : un compte « outillage » endosse des rôles dans les comptes dev et prod.
- **Élévation ponctuelle** : rôle « admin » endossé seulement avec MFA, journalisé.

## La fédération OIDC : zéro clé pour la CI

Un fournisseur d'identité externe (GitHub Actions, GitLab CI, un cluster Kubernetes) émet des **jetons OIDC** signés. Le cloud est configuré pour lui faire confiance, sous conditions :

```text
 Job GitHub ──jeton OIDC (repo, branche, environnement)──▶ AWS STS
                                                             │ vérifie signature + conditions
 Job GitHub ◀──── identifiants temporaires du rôle ──────────┘
```

| Fournisseur | Mécanisme |
|---|---|
| AWS | IAM OIDC provider + `AssumeRoleWithWebIdentity` |
| GCP | **Workload Identity Federation** (pools et providers) |
| Azure | **Federated credentials** sur une app registration ou une identité managée |

Le même principe sert dans Kubernetes : **IRSA** ou **EKS Pod Identity**, **GKE Workload Identity Federation**, **Microsoft Entra Workload ID** donnent à un pod une identité cloud sans secret.

> [!CAUTION]
> La politique de confiance est la serrure. Une condition trop large (`repo:*` ou `repo:mon-org/*` sans restriction de branche) permet à un autre dépôt, ou à une branche de PR non relue, d'obtenir les droits de production.

## GCP et Azure en bref

**GCP** : on accorde un **rôle** (ensemble de permissions) à un **principal** sur une **ressource** de la hiérarchie (organisation → dossier → projet → ressource), et l'accès est hérité vers le bas.

```bash
gcloud projects add-iam-policy-binding mechops-lab \
  --member="serviceAccount:relay@mechops-lab.iam.gserviceaccount.com" \
  --role="roles/storage.objectViewer"
```

Évite les rôles **basiques** (`Owner`, `Editor`, `Viewer`), beaucoup trop larges ; utilise les rôles **prédéfinis** ou personnalisés. Évite aussi les **clés JSON** de compte de service : attache le compte à la ressource ou utilise la fédération.

**Azure** : l'identité est gérée par **Entra ID** ; les droits sont des **attributions de rôle RBAC** (rôle + principal + portée : management group, subscription, resource group, ressource). Les **identités managées** remplacent les secrets d'application.

## Atteindre le moindre privilège

Le moindre privilège ne s'écrit pas du premier coup : il s'**affine**.

1. **Départ raisonnable** : une politique managée par le fournisseur adaptée (lecture seule, par exemple), jamais `*:*`.
2. **Observer** : CloudTrail (AWS), Cloud Audit Logs (GCP), Activity Log (Azure) enregistrent chaque appel.
3. **Réduire** : IAM Access Analyzer génère une politique à partir de l'activité réelle ; les *last accessed data* montrent les services jamais utilisés ; GCP propose des **recommandations IAM** qui retirent les permissions inutilisées.
4. **Détecter les partages externes** : Access Analyzer signale un bucket, un rôle ou une clé KMS accessible hors de ton organisation.
5. **Encadrer** : SCP pour interdire globalement (désactiver des régions, empêcher de couper CloudTrail), permission boundaries pour déléguer la création de rôles sans risque d'escalade.

```bash
# AWS : identités sans activité récente, clés anciennes
aws iam generate-credential-report && sleep 5
aws iam get-credential-report --query Content --output text | base64 --decode | cut -d, -f1,4,9,11 | column -t -s,
```

## Les erreurs qui reviennent

> [!WARNING]
> - `"Action": "*"` ou `"Resource": "*"` « temporairement » : le temporaire devient permanent.
> - Une politique de bucket avec `"Principal": "*"` sans condition : le bucket est public.
> - `iam:PassRole` sur `*` : permet de donner à une ressource n'importe quel rôle, donc d'escalader.
> - Clés d'accès jamais tournées, utilisateurs d'anciens collaborateurs jamais supprimés.
> - Le même rôle pour la CI de dev et de prod.

## À retenir

- Humains par SSO avec MFA, machines par rôles attachés ou fédération : pas de clé longue durée.
- Une politique = Effect, Action, Resource, Condition ; refus par défaut, et un Deny explicite gagne toujours.
- Assume role donne des identifiants temporaires ; la politique de confiance décide qui peut l'endosser.
- OIDC (CI, Kubernetes) remplace les secrets par des jetons signés ; resserre les conditions sur les claims.
- Le moindre privilège s'atteint en observant (logs d'audit) puis en réduisant (analyseurs d'accès, recommandations), encadré par SCP et permission boundaries.
