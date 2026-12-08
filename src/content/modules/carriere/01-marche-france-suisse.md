---
title: "Le marché DevOps en France et en Suisse"
description: "Qui recrute des profils DevOps en France et en Suisse, où, à quel salaire indicatif, sous quel statut et avec quels permis : la carte du marché avant de postuler."
track: carriere
order: 1
kind: lesson
level: intermediaire
duration: 30
objectives:
  - "Comparer les grands types d'employeurs (ESN, éditeurs, banques, public) et ce qu'ils attendent"
  - "Situer une offre de salaire dans des fourchettes indicatives France et Suisse"
  - "Distinguer CDI, freelance et portage salarial et leurs implications"
  - "Expliquer les permis B et G et les contraintes du statut de frontalier"
  - "Choisir une cible géographique en fonction des langues et du coût de la vie"
prerequisites:
  - demarrer/01-culture-devops
sources:
  - title: "Bien démarrer en DevOps"
    url: "https://www.stephane-robert.info/docs/demarrer/parcours/"
    author: "Stéphane Robert"
  - title: "HelloWork — Salaires DevOps par région"
    url: "https://www.hellowork.com/fr-fr/salaires/devops.html"
  - title: "Robert Half — Ingénieur DevOps à Paris (fourchettes de salaire)"
    url: "https://www.roberthalf.com/fr/fr/details-emploi/ingenieur-devops/paris"
  - title: "Robert Half Suisse — DevOps Engineer, Zurich"
    url: "https://www.roberthalf.com/ch/en/job-details/devops-engineer/zurich"
  - title: "SEM — Permis G UE/AELE (autorisation frontalière)"
    url: "https://www.sem.admin.ch/sem/fr/home/themen/aufenthalt/eu_efta/ausweis_g_eu_efta.html"
videos:
  - title: "Salaire et métier d'ingénieur DevOps en France (recherche)"
    url: "https://www.youtube.com/results?search_query=salaire+ing%C3%A9nieur+devops+france"
    lang: fr
  - title: "Travailler en Suisse comme frontalier (recherche)"
    url: "https://www.youtube.com/results?search_query=travailler+en+suisse+frontalier+permis+G"
    lang: fr
quiz:
  - q: "Tu habites à Annecy et tu signes un CDI à Genève en rentrant chez toi chaque soir. Quel permis te concerne en tant que ressortissant UE ?"
    options: ["Permis C", "Permis B", "Permis G", "Aucun, l'accord de libre circulation suffit"]
    answer: 2
    explain: "Le permis G est l'autorisation frontalière : résidence principale dans un État UE/AELE et retour au domicile au moins une fois par semaine. Le B suppose de s'installer en Suisse."
  - q: "Une offre suisse à 110 000 CHF et une offre lyonnaise à 55 000 € : quelle comparaison est la plus honnête ?"
    options: ["Diviser le montant suisse par le taux de change et comparer", "Comparer le revenu disponible après impôts, assurance maladie, loyer et transport", "Prendre l'offre suisse, elle est toujours plus avantageuse", "Comparer le salaire brut horaire"]
    answer: 1
    explain: "Le coût de la vie (loyer, LAMal individuelle, crèche) et la fiscalité changent radicalement l'écart. Seul le reste à vivre réel permet de comparer."
  - q: "Pour un premier poste, quel est l'atout principal d'une ESN en France ?"
    options: ["Les salaires les plus élevés du marché", "L'exposition rapide à plusieurs contextes clients et un recrutement plus ouvert aux juniors", "L'absence totale d'astreintes", "Un poste garanti chez le client final"]
    answer: 1
    explain: "Les ESN recrutent beaucoup de juniors et font tourner les consultants entre missions. Le revers : tu ne choisis pas toujours la mission, et la progression salariale dépend de ta capacité à négocier."
  - q: "Pourquoi l'allemand compte-t-il pour un poste DevOps à Zurich, même dans une équipe qui travaille en anglais ?"
    options: ["La loi impose l'allemand dans le code", "Le marché local, les clients, l'administration et une bonne partie des offres hors grandes tech le demandent", "Les outils DevOps sont en allemand", "Ce n'est jamais utile"]
    answer: 1
    explain: "Les grandes tech et certaines banques travaillent en anglais, mais beaucoup d'entreprises suisses alémaniques, d'assurances et d'administrations exigent l'allemand. Il élargit fortement le nombre d'offres accessibles."
---

## Avant d'envoyer cent CV

Beaucoup de candidats juniors envoient la même candidature partout, puis s'étonnent de ne recevoir que des refus. Le marché DevOps n'est pas un bloc : une ESN parisienne, une scale-up nantaise, une banque genevoise et un ministère n'achètent pas le même profil, ne paient pas pareil et ne recrutent pas de la même façon. Cette leçon te donne la carte, pour que tu choisisses où viser avant de préparer CV et portfolio.

> [!IMPORTANT]
> Tous les chiffres de cette leçon sont **indicatifs**. Ils viennent de sources publiques (cabinets de recrutement, agrégateurs d'annonces) dont les méthodes diffèrent. Utilise-les comme ordres de grandeur pour négocier, jamais comme une vérité.

## Les quatre familles d'employeurs

| Famille | Exemples de contexte | Ce qu'ils attendent | Pour un junior |
|---|---|---|---|
| **ESN / cabinets de conseil** | Consultant placé chez un client (régie) ou projet au forfait | Adaptabilité, stack « grand compte » (OpenShift, GitLab, Ansible, Azure/AWS) | Porte d'entrée la plus ouverte |
| **Éditeurs et scale-ups** | Produit SaaS, équipe plateforme | Kubernetes, CI/CD, IaC, culture d'astreinte, autonomie | Sélectif, mais formateur |
| **Banques, assurances, pharma, industrie** | Gros SI réglementé, souvent hybride on-prem + cloud | Rigueur, sécurité, conformité, documentation | Plutôt après 2-3 ans, ou via alternance |
| **Secteur public** | Ministères, collectivités, opérateurs de l'État | Souveraineté, cloud qualifié, logiciels libres | Salaires plus bas, stabilité, vrais sujets techniques |

Quelques réalités utiles :

- En **ESN**, demande toujours sur quelle mission tu pars et pour combien de temps. Un poste « DevOps » peut cacher du support de niveau 2. Le bon côté : en deux ans, tu vois trois ou quatre SI différents.
- Les **éditeurs** regardent ton GitHub et te font passer un exercice pratique. Ils paient souvent mieux sur les profils confirmés et attendent que tu participes aux astreintes.
- Les **grands comptes réglementés** (banque, pharma, assurance) valorisent la sécurité, l'auditabilité et la gestion du changement. Savoir parler de traçabilité, de séparation des droits et de PCA/PRA y vaut autant que Kubernetes.
- Le **secteur public** français pousse le logiciel libre et le cloud qualifié SecNumCloud. Les postes de contractuels sont accessibles sans concours.

## France : où et combien

Paris et l'Île-de-France concentrent la plus grande part des offres, mais **Lyon, Nantes, Toulouse, Lille, Bordeaux, Rennes et Grenoble** ont des écosystèmes solides. Toulouse est tirée par l'aéronautique et le spatial, Lyon par l'industrie, la santé et les éditeurs, Nantes et Rennes par les éditeurs logiciels et les ESN. Le télétravail partiel est devenu la norme, ce qui permet de viser une entreprise parisienne en vivant ailleurs, à condition de négocier les jours sur site.

Ordres de grandeur publiés (brut annuel, hors variable) :

| Repère | Valeur indicative | Source |
|---|---|---|
| Médiane Île-de-France | ~54 k€ | HelloWork |
| Médiane Provence-Alpes-Côte d'Azur | ~46 k€ | HelloWork |
| Moyenne déclarée, France entière | ~48 k€ | [Indeed](https://fr.indeed.com/career/devops/salaries) |
| Moyenne déclarée, Paris | ~55 k€ | [Indeed](https://fr.indeed.com/career/devops/salaries/Paris) |
| Senior à Paris | au-delà de 60 k€, jusqu'à ~84 k€ | Robert Half |

Lis ces chiffres avec méthode : un junior sorti d'école ou de reconversion démarre généralement **sous** les médianes, et la stack (Kubernetes en production, cloud, sécurité) fait plus bouger le salaire que le titre du poste. Pour une grille détaillée par niveau, consulte aussi la [grille Michael Page Infrastructure / DevOps / SRE](https://www.michaelpage.fr/grilles-de-salaires/technology/infrastructures-production-ing%C3%A9nieur-devops-sre).

### Freelance et portage salarial

Après quelques années, beaucoup de profils DevOps passent en **freelance**, souvent via des plateformes ou des ESN qui sous-traitent. Deux statuts dominent :

- **Micro-entreprise ou société (SASU, EURL)** : tu factures un taux journalier (TJM), tu gères compta, prévoyance et périodes sans mission.
- **Portage salarial** : une société de portage facture le client et te verse un salaire. Tu gardes le statut de salarié (chômage, mutuelle) contre des frais de gestion.

> [!WARNING]
> Ne pars pas en freelance sans au moins deux ou trois ans d'expérience en production. Les clients achètent un expert immédiatement opérationnel, pas un profil à former. Les TJM se consultent sur les baromètres des plateformes de mise en relation : compare toujours un TJM à un salaire en tenant compte des jours non facturés (congés, intercontrat, formation).

## Suisse : deux marchés en un

La Suisse paie nettement plus en valeur absolue, mais coûte nettement plus cher. Les fourchettes publiées par Robert Half (salaire d'embauche, hors bonus) pour un DevOps Engineer :

| Ville | Fourchette indicative | Source |
|---|---|---|
| Zurich | ~97 000 à 151 000 CHF (médiane ~130 000) | Robert Half Zurich |
| Genève | ~100 000 à 157 000 CHF | [Robert Half Genève](https://www.roberthalf.com/ch/en/job-details/devops-engineer/geneva) |
| Suisse, moyenne déclarée | ~119 000 CHF | [Indeed Suisse](https://ch.indeed.com/career/devops-engineer/salaries) |

Les profils en début de carrière se situent nettement plus bas. Et ces chiffres ne disent rien de ce qui reste à la fin du mois.

### Romandie et Suisse alémanique

- **Suisse romande** (Genève, Lausanne, Neuchâtel, Fribourg, Valais) : le français suffit souvent, l'anglais est très présent à Genève (organisations internationales, négoce, banques privées). La pharma et la medtech recrutent dans l'arc lémanique.
- **Suisse alémanique** (Zurich, Bâle, Berne, Zoug) : le plus gros marché IT du pays. Les grandes entreprises tech et une partie de la finance travaillent en anglais, mais **l'allemand ouvre beaucoup plus de portes** : assurances, industrie, administrations fédérales et cantonales, PME. Le quotidien se passe en dialecte suisse alémanique, l'écrit en allemand standard. Un niveau B2 en allemand est un vrai avantage concurrentiel pour un francophone.
- **Tessin** : marché plus petit, en italien.

### Les permis, version courte

Pour un ressortissant UE/AELE, la libre circulation simplifie tout, mais il faut quand même un permis :

| Permis | Pour qui | Point clé |
|---|---|---|
| **L** | Contrat de moins d'un an | Courte durée |
| **B** | Tu t'installes en Suisse avec un contrat d'au moins un an | Résidence en Suisse |
| **G** | Frontalier : résidence principale dans l'UE/AELE | Retour au domicile au moins une fois par semaine |
| **C** | Établissement après plusieurs années de séjour | Statut le plus stable |

C'est l'employeur qui fait la demande auprès de l'office cantonal sur la base de ton contrat. Pour un ressortissant hors UE/AELE, c'est beaucoup plus difficile : contingents, priorité aux candidats locaux et européens, profil très qualifié exigé.

> [!CAUTION]
> Le statut de **frontalier** a des règles fiscales et sociales propres qui dépendent du canton de travail (Genève applique un régime différent des autres cantons frontaliers) et qui encadrent le **télétravail depuis la France**. Un excès de jours télétravaillés peut changer ton pays d'imposition ou d'affiliation sociale. Vérifie la règle en vigueur auprès du canton, de ton employeur et d'une association de frontaliers avant de signer.

### Comparer une offre suisse à une offre française

Compare le **reste à vivre**, pas le brut. Côté suisse, retire : impôt à la source, cotisations (AVS, LPP), assurance maladie individuelle (ou le régime choisi en tant que frontalier), loyer si tu t'installes, transport. Côté France, retire impôts, loyer et transport. Fais le calcul dans un tableur pour chaque offre réelle.

```text
Offre A (Lyon)                       Offre B (Genève, frontalier)
brut annuel ............. €           brut annuel ............ CHF
- cotisations ........... €           - cotisations ........... CHF
- impôt ................. €           - impôt (selon régime) .. CHF / €
- loyer + transport ..... €           - assurance maladie ..... €
= reste à vivre ......... €           - transport (bouchons !)  €
                                      = reste à vivre ......... €
```

## Choisir sa cible

Une stratégie réaliste pour un junior ou une reconversion :

1. **Choisis une zone** où tu peux vivre et une langue de travail que tu maîtrises.
2. **Choisis une famille d'employeurs** cohérente avec ton profil : ESN ou alternance pour entrer vite, éditeur si ton portfolio est solide, public si la souveraineté et le libre te motivent.
3. **Lis 30 offres** de cette cible et note les outils qui reviennent. Ce sont tes priorités d'apprentissage et tes mots-clés de CV.
4. **Accepte de ne pas viser la Suisse en premier poste** si tu n'as aucune expérience : les employeurs suisses recrutent rarement des juniors sans réseau local. Deux ans en France, puis une candidature suisse avec un vrai bilan, c'est souvent plus rapide.

## À retenir

- Le marché se segmente en ESN, éditeurs, grands comptes réglementés et secteur public : chacun a ses attentes et sa porte d'entrée.
- Les salaires publiés sont des ordres de grandeur : la stack et l'expérience en production pèsent plus que l'intitulé.
- En Suisse, compare le reste à vivre, pas le brut, et vérifie les règles fiscales et de télétravail du frontalier.
- Le permis G suppose une résidence principale dans l'UE et un retour hebdomadaire ; le B suppose de s'installer.
- À Zurich, l'allemand multiplie les offres accessibles ; en Romandie, le français et l'anglais suffisent souvent.
