---
title: "Certifications : lesquelles, dans quel ordre"
description: "LFCS ou RHCSA, CKA, CKAD, CKS, Terraform Associate, AWS, GCP, Azure, RHCE : format, prix indicatif, valeur sur le marché français et suisse et ordre de passage conseillé."
track: carriere
order: 2
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Distinguer examens pratiques et QCM et ce que chacun prouve"
  - "Construire un ordre de passage cohérent avec ton profil et ta cible"
  - "Estimer le budget et réduire le coût grâce aux promotions et aux ressources gratuites"
  - "Préparer un examen pratique en conditions réelles"
prerequisites:
  - carriere/01-marche-france-suisse
sources:
  - title: "Certifications DevOps et Cloud"
    url: "https://www.stephane-robert.info/certifications/"
    author: "Stéphane Robert"
  - title: "Linux Foundation — New Certification Pricing (CKA, CKAD, CKS, LFCS)"
    url: "https://training.linuxfoundation.org/blog/new-certification-pricing/"
  - title: "HashiCorp — Terraform Associate (004)"
    url: "https://developer.hashicorp.com/certifications/terraform-associate"
  - title: "Red Hat — EX200 RHCSA"
    url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam"
  - title: "AWS — Solutions Architect Associate, présentation de l'examen"
    url: "https://aws.amazon.com/certification/certified-solutions-architect-associate/"
videos:
  - title: "Préparer la CKA (recherche)"
    url: "https://www.youtube.com/results?search_query=pr%C3%A9parer+certification+CKA+kubernetes"
    lang: fr
  - title: "CKA exam tips (search)"
    url: "https://www.youtube.com/results?search_query=kodekloud+CKA+exam+tips"
    channel: "KodeKloud"
    lang: en
  - title: "Terraform Associate full course (search)"
    url: "https://www.youtube.com/results?search_query=freecodecamp+terraform+associate"
    channel: "freeCodeCamp"
    lang: en
quiz:
  - q: "Pourquoi la CKA a-t-elle plus de poids en entretien que la plupart des QCM cloud ?"
    options: ["Elle est plus chère", "C'est un examen pratique en ligne de commande sur de vrais clusters", "Elle est valable à vie", "Elle est obligatoire pour travailler en Suisse"]
    answer: 1
    explain: "La CKA est performance-based : tu résous des tâches réelles sur des clusters en temps limité. Elle prouve un savoir-faire, là où un QCM prouve surtout des connaissances."
  - q: "Tu veux passer la CKS. Quelle condition dois-tu remplir pour planifier l'examen ?"
    options: ["Avoir la CKAD", "Avoir une CKA en cours de validité", "Avoir deux ans d'expérience déclarée", "Aucune"]
    answer: 1
    explain: "La Linux Foundation exige une CKA active pour planifier la CKS. Tu peux acheter l'examen avant, mais pas le passer."
  - q: "Ton CV vise des grands comptes français sur RHEL et Ansible. Quel duo a le plus de sens ?"
    options: ["AWS SAA puis GCP ACE", "RHCSA puis RHCE", "CKAD puis CKS", "Terraform Associate seule"]
    answer: 1
    explain: "La RHCSA prouve l'administration RHEL en pratique et la RHCE porte sur l'automatisation avec Ansible. Ce duo parle directement aux SI sous Red Hat."
  - q: "Quelle est la meilleure façon d'éviter de payer le prix catalogue d'un examen Linux Foundation ?"
    options: ["Attendre les promotions récurrentes ou acheter un bundle", "Passer l'examen dans un autre pays", "Demander un remboursement après réussite", "Utiliser un code trouvé sur un forum de dumps"]
    answer: 0
    explain: "La Linux Foundation fait des promotions régulières (notamment autour du Black Friday et du Cyber Monday) et propose des bundles. Les dumps violent le règlement de l'examen et peuvent faire révoquer la certification."
---

## Une certification, ça sert à quoi ?

Une certification ne remplace pas l'expérience. Elle sert à trois choses précises :

1. **Passer les filtres** : en ESN et chez les grands comptes, les recruteurs et les appels d'offres cherchent des mots-clés comme « CKA » ou « AWS ». Pour un junior sans expérience en production, c'est souvent ce qui déclenche le premier appel.
2. **Structurer ton apprentissage** : un programme d'examen force à couvrir les sujets ennuyeux que tu aurais sautés (stockage, RBAC, sauvegarde etcd).
3. **Prouver un savoir-faire**, à condition que l'examen soit **pratique**.

> [!IMPORTANT]
> Distingue toujours deux familles. Les examens **pratiques** (LFCS, RHCSA, RHCE, CKA, CKAD, CKS) te mettent devant un terminal avec des tâches réelles. Les examens **QCM** (Terraform Associate, AWS, GCP, Azure) vérifient des connaissances. En entretien technique, les premiers pèsent nettement plus.

## Le panorama

Prix catalogue indicatifs au moment de la rédaction, hors taxes : ils changent, vérifie toujours sur la page officielle avant d'acheter.

| Certification | Éditeur | Format | Prix indicatif | Valeur FR/CH |
|---|---|---|---|---|
| **LFCS** | Linux Foundation | Pratique, en ligne, 2 h | 445 USD | Bonne base Linux, moins connue que la RHCSA |
| **RHCSA** (EX200) | Red Hat | Pratique, 2 h 30 | ~450 à 530 € selon le pays et le revendeur | Très reconnue chez les grands comptes sous RHEL |
| **RHCE** (EX294) | Red Hat | Pratique, Ansible | du même ordre que la RHCSA | Forte en environnement Red Hat/Ansible |
| **CKA** | Linux Foundation / CNCF | Pratique, en ligne, 2 h | 445 USD | La plus demandée pour un poste DevOps |
| **CKAD** | Linux Foundation / CNCF | Pratique, en ligne, 2 h | 445 USD | Côté déploiement d'applications |
| **CKS** | Linux Foundation / CNCF | Pratique, en ligne, 2 h | 445 USD | Sécurité Kubernetes, CKA active requise |
| **Terraform Associate** (004) | HashiCorp | QCM en ligne, 1 h | 70,50 USD | Bon rapport coût/valeur pour un junior |
| **AWS Solutions Architect Associate** | AWS | QCM, 130 min | 150 USD | Très demandée en startup et chez les éditeurs |
| **Google Associate Cloud Engineer** | Google Cloud | QCM, 2 h | 125 USD | Moins répandue en FR/CH, utile si la cible est sur GCP |
| **AZ-104 Azure Administrator** | Microsoft | QCM et études de cas | prix fixé par pays | Azure est très présent chez les grands comptes et l'industrie |

Sources des prix : annonce tarifaire de la Linux Foundation (passage à 445 USD en 2025), page officielle Terraform Associate, page EX200 de Red Hat et revendeurs européens, page AWS, page [Google Associate Cloud Engineer](https://cloud.google.com/learn/certification/cloud-engineer). Pour Azure, le prix s'affiche à l'inscription sur Microsoft Learn.

Quelques détails qui comptent :

- Les examens Linux Foundation incluent une **seconde tentative** et, pour CKA, CKAD et CKS, l'accès à un **simulateur** d'examen (killer.sh) plus dur que l'examen réel. Fais-le : c'est la meilleure préparation qui existe.
- Les certifications Kubernetes sont valables **2 ans**. Les certifications AWS durent 3 ans, celles d'Azure se renouvellent chaque année via une évaluation en ligne gratuite.
- Pendant la CKA, la documentation officielle `kubernetes.io/docs` est autorisée. Savoir y naviguer vite fait partie de la préparation.

## L'ordre conseillé

Il n'y a pas un ordre universel, mais une logique : **socle système → automatisation → Kubernetes → cloud → spécialisation**.

```text
 1. LFCS ou RHCSA        (prouver Linux)
        │
 2. Terraform Associate  (peu cher, rapide, IaC)
        │
 3. CKA                  (le gros morceau, 6-10 semaines)
        │
 4. un cloud associate   (AWS SAA, AZ-104 ou GCP ACE selon ta cible)
        │
 5. CKAD → CKS           (si tu vises plateforme ou sécurité)
        │
 6. RHCE                 (si ta cible vit sur RHEL + Ansible)
```

**LFCS ou RHCSA ?** Si ta cible est la banque, l'assurance, le secteur public ou une ESN qui travaille pour eux, la RHCSA a plus de notoriété. Si tu veux une base Linux générique moins chère à repasser, la LFCS fait l'affaire. Ne passe pas les deux.

**Quel cloud ?** Lis 30 offres de ta cible et compte. En règle générale, AWS domine chez les éditeurs et startups, Azure chez les grands comptes et dans l'industrie, GCP dans quelques entreprises data. Une seule certification cloud associate suffit pour un premier poste.

**CKAD avant CKA ?** La CKAD est un peu plus accessible pour un développeur. Pour un profil Ops ou DevOps, commence par la CKA, puis la CKAD se prépare en deux à trois semaines car le recouvrement est important.

> [!TIP]
> Un junior qui arrive avec RHCSA ou LFCS, CKA et Terraform Associate, **plus** un portfolio GitHub qui montre les mêmes compétences en action, a un dossier très lisible. Les certifications ouvrent la porte, le portfolio fait la différence en entretien.

## Réduire la facture

- **Promotions Linux Foundation** : elles reviennent plusieurs fois par an, avec les plus fortes réductions autour du Black Friday et du Cyber Monday. Les **bundles** (CKA + CKAD, CKA + CKAD + CKS) réduisent encore le coût. Un examen acheté reste utilisable pendant 12 mois : achète pendant une promo, passe quand tu es prêt.
- **Employeur et financement** : en France, demande à ton employeur de financer la certification dans le plan de développement des compétences, ou regarde si une formation certifiante est éligible au CPF. En ESN, c'est souvent un argument de négociation à l'embauche.
- **Évite les dumps** : apprendre des questions volées est contraire au règlement des examens et peut entraîner la révocation. Et cela ne t'aidera pas en entretien.

## Ressources de préparation gratuites

| Examen | Ressources gratuites |
|---|---|
| LFCS / RHCSA | Une VM Rocky Linux ou AlmaLinux (compatibles RHEL), *The Linux Command Line*, les labs Linux de MechOps |
| CKA / CKAD / CKS | Documentation Kubernetes, scénarios Killercoda, kind en local, *Kubernetes the Hard Way* |
| Terraform Associate | Tutoriels officiels HashiCorp et page de révision 004, provider Docker en local |
| AWS / Azure / GCP | AWS Skill Builder (contenu gratuit), parcours Microsoft Learn, Google Cloud Skills Boost |

## Préparer un examen pratique

1. **Planifie la date** dès le départ, six à dix semaines plus tard. Sans date, la préparation s'étire.
2. **Travaille au clavier** : chaque objectif du programme doit être fait au moins deux fois de mémoire.
3. **Automatise tes réflexes** : alias, autocomplétion, génération de YAML avec `--dry-run=client -o yaml`.

```bash
# Réflexes utiles pour la CKA/CKAD
alias k=kubectl
source <(kubectl completion bash)
complete -o default -F __start_kubectl k
export do="--dry-run=client -o yaml"
k create deployment web --image=nginx --replicas=3 $do > web.yaml
k config use-context <contexte-indiqué-dans-la-question>
```

4. **Gère le temps** : saute une question bloquante, note-la, reviens à la fin. Une question à 4 % ne vaut pas vingt minutes.
5. **Vérifie toujours le contexte** : chaque question indique un cluster ou un namespace. Une tâche réussie sur le mauvais cluster vaut zéro.
6. **Prépare l'environnement** de l'examen surveillé : bureau vide, pièce d'identité, connexion stable, test technique du navigateur la veille.

> [!WARNING]
> Ne collectionne pas les badges. Cinq certifications QCM sans un seul projet concret sur GitHub inquiètent plus qu'elles ne rassurent : le recruteur technique se demande ce que tu sais vraiment faire.

## À retenir

- Les examens pratiques (RHCSA, LFCS, CKA, CKAD, CKS, RHCE) prouvent plus que les QCM.
- Ordre logique : Linux, puis Terraform Associate, puis CKA, puis un cloud, puis spécialisation.
- Choisis RHCSA ou LFCS, et un seul cloud, en fonction des offres de ta cible.
- Achète pendant les promotions Linux Foundation et utilise le simulateur inclus.
- Une certification ouvre la porte ; le portfolio et l'entretien font l'embauche.
