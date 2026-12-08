---
title: "Veille technologique et communauté"
description: "Organiser une veille DevOps tenable, choisir newsletters, podcasts et conférences en France et en Suisse, rejoindre meetups et Discords, et contribuer à l'open source pour progresser et se faire connaître."
track: carriere
order: 7
kind: lesson
level: intermediaire
duration: 25
objectives:
  - "Mettre en place une routine de veille de 30 minutes par semaine"
  - "Choisir des sources fiables en français et en anglais"
  - "Identifier les conférences et meetups utiles en France et en Suisse"
  - "Réaliser une première contribution open source utile"
prerequisites:
  - carriere/03-portfolio-github
sources:
  - title: "Le Discord de Stéphane Robert"
    url: "https://www.stephane-robert.info/docs/discord/"
    author: "Stéphane Robert"
  - title: "CNCF Landscape"
    url: "https://landscape.cncf.io/"
  - title: "CNCF Community Groups (meetups cloud native)"
    url: "https://community.cncf.io/"
  - title: "Devoxx France"
    url: "https://www.devoxx.fr/"
  - title: "GitHub Docs — Contributing to open source"
    url: "https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-open-source"
videos:
  - title: "Conférences Devoxx France (recherche)"
    url: "https://www.youtube.com/results?search_query=devoxx+france+kubernetes"
    lang: fr
  - title: "KubeCon CloudNativeCon talks (search)"
    url: "https://www.youtube.com/results?search_query=kubecon+cloudnativecon+europe"
    channel: "CNCF"
    lang: en
quiz:
  - q: "Quelle approche de veille est la plus durable ?"
    options: ["Suivre 200 comptes et tout lire", "Quelques sources de qualité, un créneau fixe chaque semaine et une note de ce qu'on retient", "Lire uniquement les annonces commerciales des éditeurs", "Ne rien suivre et apprendre au besoin"]
    answer: 1
    explain: "La veille utile est filtrée et régulière. Prendre une note transforme la lecture en connaissance réutilisable, par exemple pour ton blog ou un entretien."
  - q: "Quelle est une bonne première contribution open source pour un junior ?"
    options: ["Réécrire l'architecture d'un projet majeur sans prévenir", "Corriger une documentation ou un exemple que tu as toi-même trouvé faux, en suivant le CONTRIBUTING", "Ouvrir une issue « ça ne marche pas » sans détail", "Forker et renommer le projet"]
    answer: 1
    explain: "Tu as le contexte du problème, la correction est petite et vérifiable, et tu apprends le processus (CLA/DCO, CI, revue) sans pression."
  - q: "À quoi sert le CNCF Landscape ?"
    options: ["À acheter des licences", "À cartographier les projets cloud native par catégorie et maturité", "À passer la CKA", "À héberger des clusters gratuits"]
    answer: 1
    explain: "Il classe les projets par catégorie et indique leur statut à la CNCF (sandbox, incubating, graduated), utile pour situer un outil inconnu."
---

## Pourquoi une veille, et pourquoi limitée

L'écosystème DevOps bouge vite : un outil change de licence, une API Kubernetes est dépréciée, une faille touche une bibliothèque omniprésente. Un ingénieur qui ne suit rien se fait surprendre. Mais l'excès inverse est aussi un piège : cinquante newsletters non lues et un fil social infini donnent l'impression d'être en retard en permanence.

La règle : **peu de sources, un créneau fixe, une trace écrite**.

```text
Lundi 30 min  : trier newsletters et flux, mettre de côté 2-3 articles
Vendredi 30 min : lire en profondeur 1 article, noter 3 lignes dans devops-journey/veille.md
Chaque mois   : tester un outil repéré dans un lab jetable
```

Utilise un lecteur RSS (FreshRSS auto-hébergé, ou un service gratuit) plutôt que ta boîte mail : tu sépares la veille du reste.

## Les sources

### Newsletters (anglais)

| Source | Contenu |
|---|---|
| DevOps Weekly | Sélection hebdomadaire généraliste |
| SRE Weekly | Fiabilité, postmortems publics, incidents |
| KubeWeekly (CNCF) | Actualité Kubernetes et cloud native |
| Last Week in AWS | AWS, coûts, avec un ton critique |
| Blogs officiels | kubernetes.io/blog, blog de la CNCF, changelogs de tes outils |

> [!TIP]
> Abonne-toi aux **notes de version** des outils que tu utilises vraiment (GitHub « Watch → Releases » sur Argo CD, Terraform, Prometheus). C'est la veille la plus rentable : elle concerne directement ton travail.

### Podcasts

En français, plusieurs podcasts tech couvrent régulièrement le cloud native et le DevOps, par exemple *Les Cast Codeurs* (actualité du développement et de l'infra), *Electro Monkeys* (cloud native, Kubernetes) ou *Message à caractère informatique* (Clever Cloud). En anglais : le *Kubernetes Podcast from Google* et les épisodes des conférences CNCF. Écoute-les en trajet plutôt que de rogner sur ton temps de pratique.

### Vidéo

Les chaînes françaises Xavki et Cookieconnecté, et en anglais TechWorld with Nana, KodeKloud et la chaîne CNCF (enregistrements des KubeCon) couvrent l'essentiel. Les talks de conférence sont souvent plus utiles que les tutoriels : ce sont des retours d'expérience réels, avec leurs échecs.

### Le CNCF Landscape

Quand tu croises un outil inconnu, cherche-le sur le **CNCF Landscape** : catégorie, alternatives, statut (*sandbox*, *incubating*, *graduated*). Un projet *graduated* (Kubernetes, Prometheus, Argo, Helm...) a une gouvernance et une adoption solides ; un projet *sandbox* est prometteur mais plus risqué en production.

## Conférences

| Événement | Où | Pour quoi |
|---|---|---|
| **KubeCon + CloudNativeCon Europe** | Ville européenne différente chaque année | Le grand rendez-vous cloud native, talks en ligne ensuite |
| **Devoxx France** | Paris | Grande conférence développeurs avec une forte partie cloud, DevOps, sécurité |
| **DevOps REX** | Paris | Retours d'expérience DevOps en français |
| **Swiss Cloud Native Day** | Suisse | Communauté cloud native suisse |
| **Kubernetes Community Days** (KCD) | Éditions locales selon les années | Format communautaire, accessible |
| Conférences régionales | Nantes, Lille, Bordeaux, Lyon, Toulouse, Montpellier... | Souvent peu chères, ambiance de proximité |

Les conférences coûtent cher en billet et en déplacement. Trois astuces :

1. **Devenir bénévole** : beaucoup de conférences communautaires offrent l'entrée en échange de quelques heures d'aide.
2. **Demander à ton employeur** : c'est souvent prévu dans le budget formation.
3. **Proposer un talk** : les orateurs ne paient pas leur place, et un retour d'expérience de vingt minutes sur ton projet capstone est un excellent sujet de premier talk.

## Meetups

Les meetups sont gratuits, le soir, et c'est là que se crée le réseau qui t'apportera des recommandations. Cherche sur Meetup et sur **CNCF Community Groups** :

- **Paris** : groupes Kubernetes et cloud native, groupes par outil (HashiCorp, GitLab, Prometheus), meetups DevOps et SRE.
- **Lyon, Nantes, Toulouse, Lille, Bordeaux** : groupes cloud native ou DevOps locaux, souvent hébergés par des ESN et éditeurs qui recrutent.
- **Genève et Lausanne** : groupes cloud native de Suisse romande, en français et en anglais.
- **Zurich** : la scène la plus active de Suisse, majoritairement en anglais, avec des groupes Kubernetes, cloud native et par fournisseur cloud.

> [!IMPORTANT]
> Va au même meetup plusieurs fois. La première fois tu écoutes, la deuxième tu poses une question, la troisième tu restes pour discuter. C'est la régularité qui crée les contacts, pas une soirée isolée.

## Discords et communautés en ligne

- **Le Discord de Stéphane Robert** : une communauté francophone active autour du DevOps, de l'infra as code, de Kubernetes et des certifications. Idéal pour poser des questions en français et suivre les préparations de certification d'autres membres.
- **Le Slack Kubernetes** (`slack.k8s.io`) : canaux par SIG et par langue, dont un canal francophone.
- Les communautés des outils que tu utilises (forums HashiCorp, Discord ou Slack d'Argo, Prometheus...).

Pour poser une bonne question : contexte, ce que tu as essayé, commande et sortie exactes (sans secret), ce que tu attendais. Une question bien posée reçoit une réponse ; « ça marche pas » reste sans réponse.

## Contribuer à l'open source

Contribuer est la meilleure preuve publique de compétence, et la plus mal comprise : il ne s'agit pas d'écrire une fonctionnalité majeure dans Kubernetes dès le premier jour.

### Par où commencer

1. **Ce que tu utilises déjà** : un chart Helm, un rôle Ansible, un module Terraform, un exporter Prometheus. Tu connais leurs défauts.
2. **La documentation** : un exemple faux, une étape manquante, une traduction. C'est une contribution réelle et appréciée.
3. **Les issues étiquetées** `good first issue` ou `help wanted`.

### Le processus

```bash
# Fork sur GitHub, puis :
git clone git@github.com:<pseudo>/<projet>.git
cd <projet>
git remote add upstream https://github.com/<org>/<projet>.git
git switch -c fix/doc-helm-values
# ... modification ...
git commit -s -m "docs: fix default value of service.port in README"
git push -u origin fix/doc-helm-values
# Ouvre la pull request depuis GitHub, en suivant le modèle du projet
```

L'option `-s` ajoute la ligne `Signed-off-by` exigée par les projets qui utilisent le DCO, dont la plupart des projets CNCF. Lis toujours `CONTRIBUTING.md` avant : certains projets demandent un CLA, des tests, un format de commit particulier.

> [!TIP]
> Commente l'issue avant de commencer (« je peux m'en occuper ? ») pour éviter de travailler en double. Et ne te décourage pas si la revue prend des semaines : les mainteneurs sont souvent bénévoles.

### Au-delà du code

Répondre à des questions sur le forum d'un projet, trier des issues, reproduire un bug, relire une traduction : tout cela compte comme contribution et se voit sur ton profil.

## Ton plan sur trois mois

```text
Mois 1 : 3-4 sources RSS + Discord francophone + 1 meetup local
Mois 2 : 2e participation au meetup, 1 contribution doc sur un outil que tu utilises
Mois 3 : 1 article de blog tiré de ta veille, candidature comme bénévole à une conférence
```

## À retenir

- Une veille utile tient en une heure par semaine : peu de sources, créneau fixe, notes écrites.
- Suis les notes de version de tes outils : c'est la veille la plus rentable.
- Meetups et conférences créent le réseau qui mène aux recommandations, surtout si tu y retournes régulièrement.
- Le Discord de Stéphane Robert et le Slack Kubernetes sont de bons endroits pour poser des questions bien formulées.
- Commence l'open source par ce que tu utilises et par la documentation, en suivant le CONTRIBUTING.
