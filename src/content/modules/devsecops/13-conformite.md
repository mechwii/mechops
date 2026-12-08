---
title: "Conformité : RGPD, nLPD, ISO 27001, SOC 2, SecNumCloud, NIS2, DORA, PCI DSS"
description: "Les cadres réglementaires et normatifs que croise un ingénieur DevOps en France et en Suisse, ce qu'ils exigent concrètement de l'infrastructure et des pipelines, et comment produire les preuves automatiquement."
track: devsecops
order: 13
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Distinguer lois, règlements, normes certifiables et attestations"
  - "Résumer les exigences techniques du RGPD et de la nLPD suisse"
  - "Situer ISO 27001, SOC 2, SecNumCloud et PCI DSS et leur portée"
  - "Expliquer NIS2 et le règlement DORA, et ne pas confondre ce dernier avec les métriques DORA"
  - "Traduire des exigences de conformité en contrôles automatisés et en preuves"
prerequisites:
  - devsecops/01-devsecops-intro
sources:
  - title: "Sécuriser : la démarche globale"
    url: "https://www.stephane-robert.info/docs/securiser/socle/"
    author: "Stéphane Robert"
  - title: "ANSSI — SecNumCloud"
    url: "https://cyber.gouv.fr/secnumcloud"
  - title: "ANSSI — Directive NIS 2"
    url: "https://cyber.gouv.fr/la-directive-nis-2"
  - title: "CNIL — Le RGPD"
    url: "https://www.cnil.fr/fr/reglement-europeen-protection-donnees"
  - title: "PFPDT — Nouvelle loi sur la protection des données"
    url: "https://www.edoeb.admin.ch/fr"
videos:
  - title: "NIS2 et DORA expliqués (recherche)"
    url: "https://www.youtube.com/results?search_query=NIS2+DORA+r%C3%A8glement+cybers%C3%A9curit%C3%A9+explication"
    lang: fr
  - title: "ISO 27001 vs SOC 2 (search)"
    url: "https://www.youtube.com/results?search_query=ISO+27001+vs+SOC+2+explained"
    lang: en
quiz:
  - q: "Ton manager te demande « où en est-on sur DORA ? » dans une banque. De quoi parle-t-il le plus probablement ?"
    options: ["Des quatre métriques de performance DevOps (fréquence de déploiement, lead time...)", "Du règlement européen sur la résilience opérationnelle numérique du secteur financier, applicable depuis janvier 2025", "D'un outil de CI", "D'une certification ISO"]
    answer: 1
    explain: "Même acronyme, sujets différents. Dans le secteur financier européen, DORA désigne d'abord le règlement (UE) 2022/2554. Les métriques DORA viennent du programme de recherche DevOps Research and Assessment."
  - q: "Une violation de données personnelles présente un risque pour les personnes. Sous quel délai faut-il en principe notifier la CNIL ?"
    options: ["24 heures", "72 heures après en avoir pris connaissance", "Un mois", "Aucune notification n'est requise"]
    answer: 1
    explain: "L'article 33 du RGPD impose une notification dans les 72 heures. Les journaux, la détection et la procédure d'incident doivent permettre de tenir ce délai."
  - q: "Quelle est la différence essentielle entre ISO 27001 et SOC 2 ?"
    options: ["Aucune", "ISO 27001 est une certification du système de management de la sécurité par un organisme accrédité ; SOC 2 est un rapport d'attestation établi par un auditeur sur des contrôles, très demandé en Amérique du Nord", "SOC 2 est une loi européenne", "ISO 27001 ne concerne que le matériel"]
    answer: 1
    explain: "ISO 27001 aboutit à un certificat public sur le SMSI. SOC 2 produit un rapport détaillé (Type I ou Type II) remis aux clients sous accord de confidentialité."
  - q: "Quel est l'apport principal de SecNumCloud 3.2 par rapport à une simple certification ISO 27001 d'un fournisseur cloud ?"
    options: ["Un prix plus bas", "Des exigences techniques renforcées et des critères d'immunité face aux lois extraterritoriales non européennes", "L'absence d'audit", "Le chiffrement facultatif"]
    answer: 1
    explain: "La qualification de l'ANSSI ajoute des exigences de localisation, de contrôle capitalistique et de protection contre les législations extra-européennes, au-delà d'ISO 27001."
---

## Le problème : « on a un audit dans trois mois »

Un client exige un rapport SOC 2, un appel d'offres demande SecNumCloud, le juridique s'inquiète de NIS2. L'équipe découvre qu'elle doit prouver que chaque mise en production a été relue, que les accès sont revus chaque trimestre, que les sauvegardes sont testées, et qu'elle sait où sont les données personnelles. Rien de tout cela n'est impossible, mais tout est pénible si on le reconstitue à la main la veille de l'audit.

La conformité n'est pas la sécurité : on peut être conforme et vulnérable. Mais les exigences de conformité structurent les budgets et les priorités, et **l'ingénieur DevOps est celui qui produit les preuves**.

> [!NOTE]
> Cette leçon donne des repères techniques, pas un avis juridique. Pour toute décision, appuie-toi sur le DPO, le RSSI et les juristes de ton organisation.

## Quatre natures de textes

| Nature | Caractère | Exemples |
|---|---|---|
| Règlement européen | Directement applicable dans tous les États membres | RGPD, DORA |
| Directive européenne | Doit être transposée dans le droit de chaque État | NIS2 |
| Loi nationale | Applicable sur son territoire | nLPD (Suisse) |
| Norme ou référentiel | Volontaire, mais souvent exigé par contrat | ISO 27001, SOC 2, PCI DSS, SecNumCloud |

## Protection des données personnelles

### RGPD (Union européenne)

Le règlement (UE) 2016/679, applicable depuis mai 2018, s'applique dès que tu traites des données de personnes situées dans l'UE. Les points qui touchent directement l'infrastructure :

- **Protection des données dès la conception et par défaut** (art. 25) : minimisation, pseudonymisation, durées de conservation, environnements de test sans données réelles.
- **Sécurité du traitement** (art. 32) : chiffrement, confidentialité, intégrité, disponibilité, **capacité à restaurer**, tests réguliers des mesures.
- **Notification des violations** (art. 33) : à la CNIL sous **72 heures**, et aux personnes concernées si le risque est élevé.
- **Registre des traitements**, droits des personnes (accès, effacement), encadrement des **sous-traitants** (clauses contractuelles) et des **transferts hors UE**.

Sanctions : jusqu'à 20 millions d'euros ou 4 % du chiffre d'affaires mondial.

Traduction DevOps : savoir où sont les données personnelles (bases, sauvegardes, logs, environnements de dev), ne pas en loguer inutilement, chiffrer au repos et en transit, rendre l'effacement possible jusque dans les sauvegardes (ou documenter leur expiration), choisir des régions cloud adaptées.

### nLPD (Suisse)

La **nouvelle loi fédérale sur la protection des données** est entrée en vigueur le **1er septembre 2023**. Elle rapproche le droit suisse du RGPD :

- protection des données dès la conception et par défaut ;
- registre des activités de traitement (avec allègements pour les entreprises de moins de 250 personnes à faible risque) ;
- analyse d'impact pour les traitements à risque élevé ;
- annonce des violations au **PFPDT** (Préposé fédéral à la protection des données et à la transparence) **dans les meilleurs délais** lorsqu'elles entraînent un risque élevé ;
- transferts à l'étranger encadrés, selon la liste des pays jugés adéquats par le Conseil fédéral.

Particularité : les amendes, jusqu'à 250 000 francs, visent **les personnes physiques responsables**, pas l'entreprise. Un ingénieur qui néglige sciemment des obligations peut être concerné. Une entreprise suisse qui sert des clients européens doit souvent respecter à la fois la nLPD et le RGPD.

## Normes et attestations de sécurité

### ISO/IEC 27001

La norme internationale du **système de management de la sécurité de l'information** (SMSI). On définit un périmètre, on analyse les risques, on choisit des mesures, on les mesure et on s'améliore (cycle PDCA). La version 2022 compte **93 mesures** dans son annexe A, regroupées en quatre thèmes : organisationnelles, humaines, physiques et technologiques. La certification est délivrée par un organisme accrédité pour trois ans, avec des audits de surveillance annuels.

Mesures qui te concernent directement : gestion des accès et revue des droits, journalisation et surveillance, gestion des vulnérabilités techniques, sauvegardes, sécurité du développement, gestion des changements, gestion de la configuration, séparation des environnements.

### SOC 2

Cadre de l'AICPA (États-Unis), très demandé par les clients nord-américains des éditeurs SaaS. Ce n'est pas une certification mais un **rapport d'attestation** rédigé par un cabinet d'audit, sur les *Trust Services Criteria* : sécurité (obligatoire), disponibilité, intégrité des traitements, confidentialité, vie privée.

- **Type I** : les contrôles sont-ils bien conçus, à une date donnée ?
- **Type II** : ont-ils **fonctionné** sur une période (souvent 6 à 12 mois) ? L'auditeur échantillonne : « montrez-moi la revue de code de ces 25 changements de production ».

C'est là que l'automatisation paie : si chaque déploiement passe par une pull request approuvée et un pipeline journalisé, la preuve existe déjà.

### PCI DSS

La norme de l'industrie des cartes de paiement s'impose à quiconque stocke, traite ou transmet des données de cartes. La version 4.0 (et sa révision 4.0.1) organise **12 exigences** : segmentation réseau, configurations sécurisées, protection des données de carte stockées, chiffrement des transmissions, gestion des vulnérabilités, contrôle d'accès, authentification multifacteur, journalisation, tests de sécurité réguliers. Ses exigences « à date future » sont devenues obligatoires au 31 mars 2025.

Le meilleur conseil PCI DSS pour un DevOps : **réduire le périmètre**. Confier la saisie des cartes à un prestataire de paiement (champs hébergés, tokenisation) pour que tes systèmes ne voient jamais un numéro de carte.

### SecNumCloud

La **qualification de l'ANSSI** pour les offres cloud. Le référentiel (version 3.2) ajoute à des exigences techniques et organisationnelles exigeantes des critères de **protection contre les lois extraterritoriales** : localisation des données et des opérations dans l'UE, contrôle capitalistique, support depuis l'UE. La doctrine française « cloud au centre » impose un hébergement qualifié pour les données sensibles de l'État, et de nombreux acteurs privés (santé, opérateurs d'importance vitale) s'en inspirent. Quelques offres d'acteurs comme Outscale, OVHcloud ou Cloud Temple sont qualifiées ; la liste à jour est publiée par l'ANSSI.

Concrètement, tu travailles alors avec un catalogue de services plus restreint qu'un hyperscaler, et tu adaptes ton outillage.

## Résilience et cybersécurité : NIS2 et DORA

### NIS2

La directive (UE) 2022/2555 élargit fortement la directive NIS de 2016. Elle couvre des milliers d'entités dans 18 secteurs (énergie, transport, santé, eau, infrastructures numériques, fournisseurs cloud et de services gérés, administration, industrie, alimentaire...), classées **essentielles** ou **importantes** selon leur taille et leur criticité. La date de transposition était fixée à octobre 2024 ; en France, l'ANSSI pilote sa mise en œuvre et met à disposition un espace d'information et d'enregistrement. Vérifie l'état de la transposition sur cyber.gouv.fr.

Obligations clés :

- mesures de gestion des risques : politique de sécurité, gestion des incidents, **continuité et sauvegardes**, sécurité de la chaîne d'approvisionnement, gestion des vulnérabilités, cryptographie, contrôle d'accès, **MFA** ;
- notification des incidents importants en plusieurs temps : **alerte précoce sous 24 heures**, notification sous **72 heures**, rapport final sous un mois ;
- **responsabilité des dirigeants**, qui doivent approuver les mesures et se former ;
- sanctions jusqu'à 10 millions d'euros ou 2 % du chiffre d'affaires mondial pour les entités essentielles.

### DORA, le règlement (à ne pas confondre)

> [!WARNING]
> **DORA** désigne deux choses sans rapport. Les **métriques DORA** (*DevOps Research and Assessment*) mesurent la performance de livraison : fréquence de déploiement, lead time, taux d'échec, temps de restauration. Le **règlement DORA** (*Digital Operational Resilience Act*) est une obligation légale du secteur financier européen. Précise toujours duquel tu parles.

Le règlement (UE) 2022/2554 est **applicable depuis le 17 janvier 2025**. Il vise les banques, assurances, entreprises d'investissement, prestataires de paiement, prestataires de services sur crypto-actifs, et place sous supervision européenne les **prestataires TIC critiques** (grands fournisseurs cloud notamment). Cinq piliers :

1. **Gestion du risque TIC** : cadre documenté, inventaire des actifs et des dépendances, protection, détection, réponse, sauvegardes et restauration testées.
2. **Gestion et notification des incidents** liés aux TIC, avec classification et délais imposés.
3. **Tests de résilience opérationnelle numérique** : tests réguliers, et pour les entités les plus importantes des tests d'intrusion fondés sur la menace (**TLPT**) au moins tous les trois ans.
4. **Gestion du risque lié aux prestataires tiers** : registre d'informations de tous les contrats TIC, clauses obligatoires, stratégies de sortie.
5. **Partage d'informations** sur les menaces.

En Suisse, la FINMA impose des exigences comparables aux établissements financiers, notamment via sa circulaire sur les risques opérationnels et la résilience.

## Ce que ça change concrètement pour toi

Les textes diffèrent, mais les contrôles techniques demandés se recoupent largement :

| Exigence récurrente | Mise en œuvre DevOps | Preuve produite |
|---|---|---|
| Gestion des changements | Pull request obligatoire avec approbation, branche protégée | Historique Git, journal des PR |
| Séparation des tâches | L'auteur ne peut pas approuver ni déployer seul en prod | Règles de protection, environnements protégés |
| Gestion des vulnérabilités | Scans SCA/image en CI, délais de correction définis | Rapports SARIF, tickets, tableaux de bord |
| Contrôle d'accès | SSO, MFA, RBAC, accès temporaires, revue trimestrielle | Export des droits, comptes rendus de revue |
| Journalisation | Logs centralisés, immuables, rétention définie | Configuration versionnée, requêtes d'audit |
| Sauvegarde et restauration | Sauvegardes automatiques, **tests de restauration** planifiés | Rapports de test datés, RTO/RPO mesurés |
| Chiffrement | TLS partout, chiffrement au repos, gestion des clés | Configuration IaC, scans de configuration |
| Inventaire et supply chain | IaC, SBOM, registre des fournisseurs | Dépôts, SBOM attestés |
| Gestion des incidents | Procédure, astreinte, postmortems, délais de notification | Tickets, chronologies, postmortems |

L'approche **compliance as code** consiste à écrire ces exigences sous forme de contrôles automatiques : politiques Kyverno ou OPA, règles Trivy config et Checkov, audit Lynis ou OpenSCAP, Terraform qui interdit les régions non autorisées. Chaque exécution laisse une trace datée, et le dossier d'audit se constitue en continu au lieu d'être reconstitué en urgence.

> [!TIP]
> Quand un auditeur demande une preuve, la meilleure réponse est un lien vers un système qui la produit automatiquement (un run de pipeline, un tableau de bord), pas une capture d'écran faite la veille.

## À retenir

- Règlement, directive, loi et norme n'ont pas la même force : RGPD et DORA s'appliquent directement, NIS2 passe par la transposition, ISO 27001, SOC 2, PCI DSS et SecNumCloud sont exigés par contrat ou par marché.
- RGPD et nLPD imposent protection dès la conception, sécurité, registre et notification des violations (72 heures pour la CNIL).
- NIS2 élargit les obligations de cybersécurité à de nombreux secteurs, avec alerte sous 24 heures et responsabilité des dirigeants.
- Le règlement DORA, applicable depuis janvier 2025, encadre la résilience numérique du secteur financier ; ne le confonds pas avec les métriques DORA.
- Ton rôle : automatiser les contrôles et produire les preuves en continu (compliance as code).
