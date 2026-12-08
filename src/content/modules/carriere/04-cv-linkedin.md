---
title: "CV et LinkedIn pour un poste DevOps"
description: "Structurer un CV DevOps lisible par un ATS et par un humain, adapter les conventions françaises et suisses, chiffrer ses réalisations, optimiser LinkedIn et choisir une stratégie d'entrée junior."
track: carriere
order: 4
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Rédiger un CV DevOps d'une à deux pages centré sur des réalisations chiffrées"
  - "Adapter CV et dossier de candidature aux usages français et suisses"
  - "Placer les bons mots-clés pour passer les filtres ATS sans bourrage"
  - "Optimiser un profil LinkedIn pour être trouvé par les recruteurs"
  - "Choisir une stratégie d'entrée adaptée (alternance, stage, ESN, reconversion)"
prerequisites:
  - carriere/03-portfolio-github
sources:
  - title: "Bien démarrer en DevOps"
    url: "https://www.stephane-robert.info/docs/demarrer/parcours/"
    author: "Stéphane Robert"
  - title: "Apec — Conseils CV et candidature"
    url: "https://www.apec.fr/"
  - title: "ch.ch — Travail en Suisse (portail officiel)"
    url: "https://www.ch.ch/fr/travail/"
  - title: "LinkedIn Aide"
    url: "https://www.linkedin.com/help/linkedin"
videos:
  - title: "CV DevOps : conseils (recherche)"
    url: "https://www.youtube.com/results?search_query=cv+devops+conseils"
    lang: fr
  - title: "DevOps resume tips (search)"
    url: "https://www.youtube.com/results?search_query=devops+engineer+resume+tips"
    lang: en
quiz:
  - q: "Quelle ligne de CV est la plus convaincante ?"
    options: ["Responsable de la CI/CD", "Utilisation de Jenkins, Docker, Kubernetes", "Migration de 14 pipelines Jenkins vers GitHub Actions : temps de build divisé par 3, zéro serveur CI à maintenir", "Passionné par le DevOps"]
    answer: 2
    explain: "Elle décrit une action, un périmètre et un résultat mesurable. Les mots-clés y sont, mais au service d'une réalisation."
  - q: "Pour un dossier de candidature en Suisse, qu'ajoute-t-on souvent par rapport à la France ?"
    options: ["Un extrait de casier judiciaire", "Les copies de diplômes et les certificats de travail des employeurs précédents", "Une lettre de recommandation de la mairie", "Un test de personnalité"]
    answer: 1
    explain: "En Suisse, le dossier complet comprend souvent lettre, CV, diplômes et certificats de travail. Le certificat de travail est un document qualitatif que l'employeur suisse rédige à la fin d'un contrat."
  - q: "Comment passer un filtre ATS honnêtement ?"
    options: ["Copier l'offre en texte blanc dans le CV", "Reprendre les termes exacts de l'offre pour les compétences que tu possèdes réellement, dans un CV au format simple", "Mettre le CV en image pour le protéger", "Lister 80 technologies"]
    answer: 1
    explain: "Un ATS analyse le texte : format simple, intitulés standards, termes exacts de l'offre. Le texte caché est repéré et disqualifiant."
  - q: "Tu es en reconversion depuis le support informatique. Quelle stratégie maximise tes chances ?"
    options: ["Cacher ton expérience passée", "Valoriser ce qui est transférable (incidents, scripts, astreintes) et montrer un portfolio DevOps", "Postuler uniquement à des postes senior", "Attendre d'avoir cinq certifications"]
    answer: 1
    explain: "L'expérience terrain (gestion d'incidents, contact utilisateur, scripts) est un atout. Le portfolio comble l'écart technique."
---

## Un CV se lit en trente secondes

Ton CV a deux lecteurs : un **ATS** (logiciel de tri des candidatures) qui cherche des mots-clés, puis un **humain** pressé qui cherche des preuves. Un bon CV DevOps sert les deux : texte simple et structuré pour la machine, réalisations concrètes pour l'humain.

## La structure

```text
┌─────────────────────────────────────────────────────────┐
│ Prénom Nom — Ingénieur DevOps                           │
│ Ville · téléphone · e-mail · LinkedIn · GitHub          │
├─────────────────────────────────────────────────────────┤
│ Accroche (3 lignes) : qui tu es, ce que tu sais faire,  │
│ ce que tu cherches                                      │
├─────────────────────────────────────────────────────────┤
│ Compétences, groupées par domaine                       │
│ Expériences (anté-chronologique) : 3-5 puces chiffrées  │
│ Projets (si junior : AVANT les expériences hors IT)     │
│ Certifications                                          │
│ Formation                                               │
│ Langues (avec niveau CECR : B2, C1...)                  │
└─────────────────────────────────────────────────────────┘
```

- **Une page** pour un junior, deux au maximum ensuite.
- **Format** : PDF généré depuis un traitement de texte ou un outil comme LaTeX/Markdown, une seule colonne de préférence. Les CV en deux colonnes avec icônes et jauges de compétences sont souvent mal lus par les ATS, et une jauge « Docker 4/5 » ne veut rien dire.
- **Compétences groupées** : « Conteneurs : Docker, Podman, Kubernetes, Helm » se lit mieux qu'une liste de quarante logos.

## Des réalisations, pas des responsabilités

Chaque puce suit le schéma **action + périmètre + résultat**. Si tu n'as pas de chiffre exact, donne un ordre de grandeur honnête.

| Faible | Fort |
|---|---|
| Gestion de l'infrastructure | Provisionnement de 3 environnements AWS en Terraform (12 modules), création d'un environnement de test en 15 min au lieu de 2 jours |
| Mise en place du monitoring | Déploiement de Prometheus et Grafana sur 40 serveurs, alertes sur SLO qui ont réduit les fausses alertes nocturnes de moitié |
| Participation aux déploiements | Automatisation du déploiement d'une API (GitHub Actions + Argo CD) : passage de 1 livraison par mois à plusieurs par semaine |

Pour un **junior**, la section **Projets** joue ce rôle :

```text
relay-platform — github.com/<pseudo>/relay-platform
• Déploiement d'une API Python sur k3s en GitOps (Argo CD, Helm, 3 environnements)
• Chaîne CI : tests, scan Trivy, SBOM, signature Cosign, politique Kyverno
• Observabilité : SLO de disponibilité à 99,5 %, alertes burn-rate, runbooks
```

> [!WARNING]
> N'écris jamais une compétence que tu ne peux pas défendre pendant dix minutes en entretien. Le recruteur technique va justement creuser la ligne la plus ambitieuse de ton CV.

## Mots-clés et ATS

1. Lis l'offre et surligne les outils et pratiques demandés.
2. Pour chaque terme que tu **maîtrises réellement**, utilise **l'orthographe exacte** de l'offre (« GitLab CI », « Kubernetes », « Infrastructure as Code »).
3. Place-les dans le contexte d'une réalisation, pas seulement dans une liste.
4. Adapte l'accroche et l'ordre des compétences à chaque famille d'offres. Garde deux ou trois variantes du CV, pas une par candidature.

Évite les acronymes seuls la première fois : « Infrastructure as Code (Terraform) », « CI/CD (GitHub Actions) ».

## France et Suisse : les différences

| Usage | France | Suisse |
|---|---|---|
| Longueur | 1 page junior, 2 max | 1 à 2 pages, souvent 2 |
| Photo | Facultative, de moins en moins attendue | Encore fréquente, surtout en Suisse alémanique |
| Infos personnelles | Âge et situation familiale à éviter | Nationalité et **permis** souvent indiqués |
| Lettre de motivation | Souvent demandée, de plus en plus courte | Généralement attendue, formelle |
| Pièces jointes | CV + lettre | Dossier complet : lettre, CV, diplômes, **certificats de travail** |
| Langues | Niveau indiqué | Niveau CECR précis, crucial (allemand, anglais, français) |

Le **certificat de travail** suisse est un document que l'employeur doit remettre à la fin d'un contrat. Si tu viens de France, joins tes attestations ou lettres de recommandation à la place. Indique aussi clairement ton statut : « Ressortissant UE, permis G envisagé (domicile à Annemasse) » évite une question bloquante.

### La lettre de motivation

Courte (une demi-page à une page), elle répond à trois questions :

1. **Pourquoi cette entreprise** : un élément précis (leur stack, un article de leur blog tech, un produit).
2. **Ce que tu apportes** : deux réalisations directement liées à l'offre, avec lien vers le projet GitHub correspondant.
3. **La suite** : disponibilité, mobilité, permis.

Pas de formule générique copiable d'une candidature à l'autre : un recruteur en lit des dizaines par jour et les repère immédiatement.

## LinkedIn

Les recruteurs cherchent sur LinkedIn par **titre**, **compétences** et **localisation**. Optimise ces trois champs :

- **Titre** : « Ingénieur DevOps | Kubernetes · Terraform · GitHub Actions | Lyon » plutôt que « En recherche d'opportunités ».
- **Infos (About)** : cinq à huit lignes, ton positionnement, deux projets avec liens, ce que tu cherches.
- **Expériences** : les mêmes réalisations chiffrées que sur le CV.
- **Compétences** : jusqu'à cinquante, mets en avant les cinq plus importantes.
- **Section « Sélection »** : épingle tes projets GitHub, un article, une présentation.
- **Open to Work** : visible de tous ou seulement des recruteurs, selon ta situation actuelle.
- **Langue** : un profil secondaire en anglais (ou en allemand pour Zurich) élargit les recherches qui te trouvent.

Publie de temps en temps : un projet terminé, un retour de meetup, une leçon tirée d'une erreur. Commenter intelligemment les posts de personnes de ton domaine crée aussi des contacts.

## Stratégies d'entrée pour un junior

| Voie | Pour qui | Points d'attention |
|---|---|---|
| **Alternance** | Étudiants et reconversions via une formation diplômante | Excellente porte d'entrée : expérience réelle + diplôme. Commence à chercher l'entreprise tôt, souvent avant la rentrée |
| **Stage** | Étudiants en fin de cursus | Vise un stage avec un vrai périmètre (une plateforme, un pipeline), pas du support |
| **ESN** | Juniors et reconversions | Recrutement ouvert, diversité de missions. Demande la mission précise et la politique de formation |
| **Reconversion depuis l'IT** | Admin sys, support, réseau, dev | Ton expérience est un atout : incidents, scripts, astreintes. Vise une évolution interne si possible |
| **Reconversion hors IT** | Autres métiers | Formation sérieuse + portfolio + alternance ou ESN. Compte un à deux ans de travail régulier |

> [!TIP]
> La recommandation reste le canal le plus efficace. Une personne rencontrée en meetup qui transmet ton CV en interne vaut plus que cinquante candidatures en ligne. Voir la leçon sur la veille et la communauté.

## Avant d'envoyer : la check-list

```text
[ ] Titre du CV = intitulé du poste visé
[ ] Accroche adaptée à l'offre
[ ] Chaque expérience/projet : 3-5 puces action + périmètre + résultat
[ ] Liens GitHub et LinkedIn cliquables, dépôts publics et propres
[ ] Termes exacts de l'offre présents (seulement s'ils sont vrais)
[ ] Langues avec niveau CECR ; permis indiqué pour la Suisse
[ ] PDF nommé Prenom-Nom-CV-DevOps.pdf
[ ] Relu par quelqu'un d'autre
```

## À retenir

- Un CV DevOps sert deux lecteurs : l'ATS (texte simple, termes exacts) et l'humain (réalisations chiffrées).
- Chaque puce : action, périmètre, résultat. Pour un junior, la section Projets remplace l'expérience.
- La Suisse attend un dossier complet (diplômes, certificats de travail) et un permis clairement indiqué.
- LinkedIn se trouve par titre, compétences et localisation : optimise ces trois champs.
- Alternance, ESN et reconversion valorisant l'expérience passée sont les entrées les plus réalistes.
