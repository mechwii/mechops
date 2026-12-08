---
title: "Le métier : DevOps, SRE, Cloud et Platform engineer en France et en Suisse"
description: "Ce que font vraiment un DevOps, un SRE, un Cloud et un Platform engineer, les compétences attendues, les types d'employeurs et les marchés de Paris, Lyon, Genève, Lausanne et Zurich."
track: demarrer
order: 2
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Distinguer les missions d'un DevOps, d'un SRE, d'un Cloud engineer et d'un Platform engineer"
  - "Lister les compétences techniques et humaines attendues à l'embauche"
  - "Comparer ESN, éditeur produit et grand compte comme premier employeur"
  - "Situer les principaux bassins d'emploi en France et en Suisse romande et alémanique"
  - "Lire une offre d'emploi pour en extraire le vrai périmètre du poste"
prerequisites:
  - demarrer/01-culture-devops
sources:
  - title: "Les métiers de l'informatique et du DevOps"
    url: "https://www.stephane-robert.info/metiers/"
    author: "Stéphane Robert"
  - title: "Bien démarrer en DevOps"
    url: "https://www.stephane-robert.info/docs/demarrer/parcours/"
    author: "Stéphane Robert"
  - title: "roadmap.sh — DevOps"
    url: "https://roadmap.sh/devops"
  - title: "Google SRE Book (gratuit en ligne)"
    url: "https://sre.google/sre-book/table-of-contents/"
videos:
  - title: "Le métier d'ingénieur DevOps (recherche)"
    url: "https://www.youtube.com/results?search_query=m%C3%A9tier+ing%C3%A9nieur+devops+france"
    lang: fr
  - title: "DevOps vs SRE vs Platform Engineer (search)"
    url: "https://www.youtube.com/results?search_query=devops+vs+sre+vs+platform+engineer"
    lang: en
quiz:
  - q: "Une offre « Ingénieur DevOps » demande surtout d'astreinte, de SLO, de postmortems et de réduction du toil. Quel intitulé décrirait le mieux ce poste ?"
    options: ["Cloud architect", "Site Reliability Engineer", "Développeur back-end", "Administrateur réseau"]
    answer: 1
    explain: "SLO, error budgets, astreinte et réduction du travail manuel répétitif sont le cœur du rôle SRE, quel que soit l'intitulé affiché sur l'offre."
  - q: "Quel est l'avantage principal d'une ESN pour un premier poste DevOps ?"
    options: ["Les salaires y sont toujours les plus élevés", "On y voit plusieurs contextes clients et piles techniques en peu de temps", "On n'y fait jamais d'astreinte", "On y travaille uniquement sur du produit interne"]
    answer: 1
    explain: "L'ESN place ses consultants en mission chez des clients variés. C'est une accélération de l'expérience, avec le risque de missions peu formatrices qu'il faut savoir refuser ou écourter."
  - q: "À Zurich, quelle langue est généralement attendue dans les équipes techniques, en plus de l'allemand pour le contexte local ?"
    options: ["L'italien", "L'anglais", "Le romanche", "Aucune, le français suffit"]
    answer: 1
    explain: "Les équipes tech zurichoises sont très internationales et travaillent souvent en anglais. L'allemand (et la compréhension du suisse allemand) reste un vrai plus pour l'intégration et les clients locaux."
  - q: "Pourquoi les fourchettes de salaire de cette leçon ne doivent-elles pas être prises comme référence ?"
    options: ["Parce qu'elles sont secrètes", "Parce que le marché bouge chaque année et dépend fortement de la ville, du secteur et du profil", "Parce que les salaires sont fixés par la loi", "Parce que les DevOps sont payés à la tâche"]
    answer: 1
    explain: "Ce ne sont que des ordres de grandeur. Vérifie toujours les enquêtes de rémunération récentes et les offres réelles de ta région avant de négocier."
---

## Le problème de départ

Tape « DevOps » dans un site d'emploi et tu obtiens des centaines d'offres qui ne décrivent pas le même métier. L'une cherche un administrateur Linux qui saura écrire un pipeline GitLab, l'autre un développeur Go qui construit une plateforme Kubernetes interne, une troisième un expert AWS qui optimise une facture cloud. Le mot est devenu un **intitulé de poste fourre-tout**.

Avant d'apprendre quoi que ce soit, tu dois savoir **quel poste tu vises**, parce que ça change l'ordre dans lequel tu travailles les pistes de MechOps et les projets que tu montreras.

## Quatre familles de postes

| Intitulé courant | Question centrale | Missions typiques | Outils fréquents |
|---|---|---|---|
| **DevOps engineer** | Comment livrer vite et sans casse ? | Pipelines CI/CD, conteneurisation, IaC, environnements, accompagnement des devs | GitLab CI, GitHub Actions, Docker, Terraform, Ansible |
| **SRE** | Comment garder le service fiable ? | SLO, alerting, astreinte, gestion d'incident, postmortems, capacité, automatisation du toil | Prometheus, Grafana, OpenTelemetry, Kubernetes, Python/Go |
| **Cloud engineer** | Comment bâtir et payer correctement l'infra cloud ? | Landing zones, réseau cloud, IAM, sécurité, coûts (FinOps), migrations | AWS, Azure, GCP, Scaleway, OVHcloud, Terraform |
| **Platform engineer** | Comment rendre les équipes autonomes ? | Plateforme interne (IDP), templates, golden paths, self-service, Kubernetes multi-équipes | Kubernetes, Argo CD, Backstage, Crossplane, operators |

Ces rôles se chevauchent largement. Dans une start-up de 30 personnes, une seule personne fait les quatre. Dans une banque, ce sont quatre équipes distinctes avec des process de validation entre elles.

> [!IMPORTANT]
> Lis la **liste des missions**, jamais seulement le titre. Une offre « DevOps » où 80 % des tâches sont « gestion des tickets N2 et patching mensuel » est un poste d'exploitation classique. Ce n'est pas un défaut en soi, mais ce n'est pas ce que tu crois acheter.

### Une journée type, concrètement

Un DevOps en équipe produit va par exemple : relire une PR qui modifie un module Terraform, débloquer un pipeline qui échoue à cause d'un runner saturé, ajouter un scan de vulnérabilités sur les images, expliquer à un développeur pourquoi son conteneur est tué par l'OOM killer, puis passer une heure sur un chantier de fond (migrer les secrets vers un coffre). Un SRE d'astreinte, lui, commence par la revue des alertes de la nuit et finit peut-être en rédigeant un postmortem.

## Les compétences attendues

Les recruteurs évaluent trois blocs.

**Le socle système**, non négociable : Linux (droits, processus, systemd, stockage, journalisation), réseau (TCP/IP, DNS, HTTP, TLS, pare-feu), shell et un langage de script (Python le plus souvent, Go de plus en plus). C'est ce que les pistes Linux, Shell et Réseau de MechOps couvrent, et c'est ce qui fait la différence en entretien technique : on te demandera pourquoi un service ne démarre pas, pas de réciter une définition de Kubernetes.

**Les outils de la chaîne** : Git, conteneurs, un outil de CI, Terraform ou OpenTofu, Ansible, Kubernetes, une pile d'observabilité, au moins un cloud. Personne ne maîtrise tout. On attend une **profondeur réelle sur quelques briques** et la capacité d'apprendre les autres.

**Les compétences humaines**, souvent décisives :

- expliquer un problème technique à un développeur, un chef de projet ou un client ;
- écrire : documentation, README, postmortems, propositions d'architecture ;
- garder son calme en incident et prioriser ;
- dire « je ne sais pas, je vérifie » au lieu d'improviser.

> [!TIP]
> Un dépôt GitHub public avec des labs propres, un README par projet et un historique de commits régulier vaut souvent plus qu'une certification de plus. MechOps est construit pour te faire produire exactement ce dépôt.

## Trois types d'employeurs

| Employeur | Ce que tu y gagnes | Points de vigilance |
|---|---|---|
| **ESN / société de conseil** (en Suisse on parle aussi de « régie » ou de location de services) | Recrutement plus ouvert aux juniors, variété des missions, montée en compétence rapide | Mission imposée, parfois loin de la technique ; tu factures du temps ; vérifie la politique de formation |
| **Éditeur / entreprise produit** (SaaS, scale-up, fintech) | Tu possèdes ton système de bout en bout, pratiques modernes, impact visible | Recrutement plus sélectif, souvent en anglais, astreinte fréquente |
| **Grand compte** (banque, assurance, industrie, secteur public, organisations internationales) | Échelle, stabilité, budgets de formation, contrats solides | Process lourds, outillage parfois ancien, cloisonnement entre équipes |

Il n'y a pas de bon choix universel. Un parcours fréquent : deux ou trois ans en ESN pour accumuler les contextes, puis passage chez un éditeur ou un grand compte sur un poste choisi. En Suisse, de nombreux profils travaillent aussi en **freelance** via des sociétés de portage ou de placement.

## Les bassins d'emploi

### France

- **Paris et Île-de-France** : de loin le premier marché. Sièges des grands comptes, éditeurs, scale-ups, ESN. Beaucoup d'offres, beaucoup de concurrence.
- **Lyon** : deuxième pôle tech, avec un tissu dense d'ESN, d'industriels et d'éditeurs.
- **Lille, Nantes, Rennes, Toulouse, Bordeaux, Grenoble, Sophia-Antipolis, Aix-Marseille** : marchés réels, souvent plus accessibles aux juniors qui sont sur place.

Le français suffit dans la majorité des postes, mais **l'anglais technique écrit** est indispensable : documentation, issues GitHub, messages d'erreur, et de plus en plus d'équipes internationales.

### Suisse

- **Genève** : banques privées, négoce, organisations internationales, ONG. Langue de travail française, avec beaucoup d'anglais.
- **Lausanne et l'arc lémanique** : EPFL et son écosystème de start-ups, éditeurs, medtech, grands groupes de l'agroalimentaire.
- **Zurich** : premier marché tech du pays, sièges de grandes banques et assurances, centres de R&D de grands groupes technologiques. Les équipes tech travaillent souvent en anglais ; l'allemand est un atout fort.
- **Bâle** (pharma), **Berne** (administration fédérale, où l'allemand et le français sont attendus), **Zoug** (finance, crypto).

> [!NOTE]
> Travailler en Suisse depuis la France est courant (statut de frontalier), avec des règles fiscales, de permis et de télétravail spécifiques selon le canton et ton pays de résidence. Renseigne-toi sur les sites officiels avant de signer.

## Télétravail

Le télétravail partiel (deux à trois jours par semaine) est devenu la norme dans les métiers DevOps en France. Le full remote existe, surtout chez les éditeurs, mais il est plus rare pour un premier poste. En ESN, la règle dépend du **client**, pas de l'ESN. Pour les frontaliers en Suisse, le nombre de jours de télétravail possibles est encadré par des accords fiscaux et de sécurité sociale entre pays : c'est un point à vérifier pour chaque offre.

## Les salaires : des ordres de grandeur seulement

> [!WARNING]
> Les chiffres ci-dessous sont des **indications grossières** pour te situer, en brut annuel, et non une référence. Ils varient fortement selon la ville, le secteur, la taille de l'entreprise et ton profil, et bougent chaque année. Consulte toujours des enquêtes de rémunération récentes et compare avec les offres publiées de ta région.

| Profil | France (hors Paris → Paris) | Suisse romande / Zurich |
|---|---|---|
| Junior (0-2 ans) | environ 35 à 45 k€ | environ 80 à 100 kCHF |
| Confirmé (3-6 ans) | environ 45 à 60 k€ | environ 100 à 130 kCHF |
| Senior / lead | environ 60 à 80 k€ et plus | environ 120 à 160 kCHF et plus |

Ne compare jamais un salaire suisse et un salaire français sans intégrer le coût de la vie (logement, assurance maladie obligatoire, transports) et la fiscalité. Le chiffre brut est trompeur.

## Lire une offre comme un pro

Avant de postuler, réponds à ces questions à partir de l'annonce :

1. **Quel pourcentage du temps** est du build (projets) et quel pourcentage est du run (tickets, incidents) ?
2. **Quelle pile précise** ? « Cloud » ne veut rien dire ; « AWS, EKS, Terraform, GitLab CI » si.
3. **Astreinte** ou non, et comment est-elle rémunérée ?
4. **Taille de l'équipe** et à qui tu rapportes.
5. Pour une ESN : la mission est-elle déjà identifiée, chez quel client, et pour combien de temps ?

En entretien, pose ces questions toi-même. C'est aussi un signal de maturité.

## À retenir

- « DevOps » est un intitulé flou : lis les missions pour savoir si le poste est DevOps, SRE, Cloud ou Platform.
- Le socle Linux, réseau et scripting est ce qui se teste le plus en entretien.
- ESN, éditeur et grand compte offrent des trajectoires différentes, aucune n'est mauvaise par nature.
- Paris, Lyon, Genève, Lausanne et Zurich concentrent l'emploi ; l'anglais technique est indispensable partout.
- Les salaires cités ne sont que des ordres de grandeur : vérifie des enquêtes récentes avant de négocier.
