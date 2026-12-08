---
title: "Réussir les entretiens techniques DevOps"
description: "Les étapes d'un processus de recrutement DevOps, le troubleshooting en direct, le system design d'une plateforme CI/CD ou d'une stack web haute disponibilité, les exercices à la maison et l'entretien comportemental."
track: carriere
order: 5
kind: lesson
level: avance
duration: 40
objectives:
  - "Décrire les étapes typiques d'un processus de recrutement DevOps et s'y préparer"
  - "Mener un exercice de troubleshooting en direct avec une méthode explicite"
  - "Structurer une réponse de system design pour une plateforme CI/CD ou une stack web HA"
  - "Rendre un exercice à la maison qui se distingue"
  - "Répondre aux questions comportementales avec la méthode STAR"
prerequisites:
  - carriere/04-cv-linkedin
sources:
  - title: "Observabilité — parcours"
    url: "https://www.stephane-robert.info/docs/observabilite/parcours/"
    author: "Stéphane Robert"
  - title: "Google SRE Book — Effective Troubleshooting"
    url: "https://sre.google/sre-book/effective-troubleshooting/"
  - title: "devops-exercises (bregman-arie)"
    url: "https://github.com/bregman-arie/devops-exercises"
  - title: "System Design Primer"
    url: "https://github.com/donnemartin/system-design-primer"
videos:
  - title: "Entretien DevOps : préparation (recherche)"
    url: "https://www.youtube.com/results?search_query=entretien+technique+devops"
    lang: fr
  - title: "DevOps mock interview (search)"
    url: "https://www.youtube.com/results?search_query=devops+mock+interview+troubleshooting"
    lang: en
quiz:
  - q: "En troubleshooting en direct, l'interviewer dit « le site renvoie une 502 ». Quelle première action montre le mieux ta méthode ?"
    options: ["Redémarrer tous les services", "Annoncer ton hypothèse et vérifier le maillon le plus proche de l'erreur (le reverse proxy et son upstream)", "Lire tout le code de l'application", "Demander l'accès root à la base de données"]
    answer: 1
    explain: "Une 502 vient du proxy qui n'obtient pas de réponse valide de l'upstream. Tu pars de là, en annonçant ce que tu vérifies et pourquoi."
  - q: "Dans un exercice de system design, que faut-il faire AVANT de dessiner l'architecture ?"
    options: ["Choisir le cloud provider", "Clarifier les exigences : charge, SLO, contraintes, périmètre", "Écrire le Terraform", "Lister tous les outils CNCF"]
    answer: 1
    explain: "Sans exigences, impossible de justifier un choix. Les questions de cadrage sont elles-mêmes évaluées."
  - q: "Que signifie le R de STAR ?"
    options: ["Risque", "Résultat", "Rôle", "Retour"]
    answer: 1
    explain: "Situation, Tâche, Action, Résultat. Le résultat, idéalement mesurable, est la partie la plus souvent oubliée."
  - q: "Un exercice à la maison est annoncé pour « environ 3 heures ». Quelle attitude est la plus judicieuse ?"
    options: ["Y passer une semaine pour tout perfectionner", "Respecter l'ordre de grandeur, livrer un résultat qui fonctionne et documenter ce que tu ferais avec plus de temps", "Rendre seulement un schéma", "Refuser par principe"]
    answer: 1
    explain: "Les évaluateurs comparent des rendus à effort comparable. Un README qui liste les compromis et la suite montre ton jugement."
---

## À quoi s'attendre

Le processus varie selon la taille de l'entreprise, mais on retrouve presque toujours ces étapes :

| Étape | Durée typique | Ce qui est évalué |
|---|---|---|
| Appel recruteur / RH | 20-30 min | Motivation, attentes salariales, disponibilité, permis |
| Entretien manager | 45 min | Parcours, projets, adéquation avec l'équipe |
| Test technique | 1-2 h en direct, ou exercice à la maison | Savoir-faire concret |
| Entretien technique approfondi / system design | 1 h | Raisonnement, compromis, profondeur |
| Entretien comportemental / culture | 45 min | Collaboration, gestion d'incidents, apprentissage |
| Références et offre | variable | — |

En ESN, ajoute souvent un **entretien client** : le consultant est présenté au client final, qui valide le profil pour la mission. Prépare-le comme un entretien technique à part entière.

> [!TIP]
> Dès l'appel recruteur, demande : combien d'étapes, quel type de test technique, avec qui. Tu pourras préparer précisément au lieu de tout réviser.

## Le troubleshooting en direct

C'est l'exercice le plus courant pour un poste DevOps. On te donne une machine ou un cluster cassé (ou on te décrit un symptôme à l'oral) et on t'observe. **Ta méthode compte plus que la solution.**

### La méthode à verbaliser

```text
1. Reformuler le symptôme      « Le site répond 502 depuis 10 min, pour tous les utilisateurs ? »
2. Délimiter                   Qu'est-ce qui a changé ? Un seul composant ou tous ?
3. Suivre le chemin            DNS → LB → reverse proxy → app → base
4. Hypothèse + vérification    « Je pense que l'upstream est down, je vérifie avec... »
5. Corriger au plus simple     Rétablir le service d'abord
6. Expliquer la cause racine   Et ce qui éviterait la récidive
```

Exemple sur une VM Linux où Nginx renvoie une 502 devant `relay` :

```bash
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost/        # 502 confirmé
sudo tail -n 20 /var/log/nginx/error.log                           # connect() failed (111: Connection refused) upstream 127.0.0.1:8080
ss -ltnp | grep 8080                                               # rien n'écoute
systemctl status relay                                             # failed
journalctl -u relay -n 50 --no-pager                               # KeyError: 'DATABASE_URL' ou port déjà pris...
```

Sur Kubernetes, le même réflexe : `kubectl get pods`, `kubectl describe pod`, `kubectl logs --previous`, `kubectl get endpoints`, `kubectl get events --sort-by=.lastTimestamp`.

Les classiques à savoir diagnostiquer : disque plein (`df -h`, `df -i`, `du`), service qui ne démarre pas (`journalctl`), port déjà utilisé (`ss -ltnp`), DNS (`dig`, `/etc/resolv.conf`), certificat expiré (`openssl s_client`), permission refusée (droits, SELinux), pod en `CrashLoopBackOff` ou `ImagePullBackOff`, Service sans endpoints (labels qui ne correspondent pas).

> [!IMPORTANT]
> Parle en continu. Un silence de trois minutes pendant que tu tapes ne permet pas à l'interviewer de t'évaluer. Dis ce que tu cherches, ce que tu as trouvé, ce que tu en déduis. Si tu ne connais pas une commande, dis ce que tu cherches à obtenir : c'est déjà une bonne réponse.

## Le system design pour DevOps

On ne te demandera pas de concevoir Twitter, mais plutôt : « Conçois une plateforme CI/CD pour 50 développeurs » ou « Héberge cette application web en haute disponibilité ». Structure ta réponse en cinq temps.

### 1. Cadrer (5-10 minutes)

Pose des questions avant de dessiner : combien d'utilisateurs ou de requêtes par seconde ? quel SLO ? quelles contraintes (cloud imposé, données en Suisse, budget, conformité) ? combien d'équipes ? quel existant ?

### 2. Proposer une première architecture simple

Exemple pour une stack web HA :

```text
                    DNS (TTL court)
                         │
                  Load balancer (2 zones)
                 ┌───────┴───────┐
           App (zone A)     App (zone B)     ← sans état, autoscaling
                 └───────┬───────┘
          Cache Redis (réplica)   PostgreSQL primaire ──réplication──▶ standby (autre zone)
                                         │
                              Sauvegardes chiffrées hors site + test de restauration
```

### 3. Dérouler les exigences non fonctionnelles

- **Disponibilité** : pas de point unique de défaillance, au moins deux zones, bascule base de données testée.
- **Déploiement** : rolling ou canary, rollback rapide, migrations de base compatibles avec l'ancienne version.
- **Observabilité** : métriques RED, logs centralisés, traces, alertes sur SLO.
- **Sécurité** : TLS partout, secrets dans un coffre, moindre privilège, réseau segmenté.
- **Reprise après sinistre** : RPO et RTO chiffrés, restauration testée régulièrement.

### 4. Pour une plateforme CI/CD

```text
Dev ─▶ Git (branches protégées, revue) ─▶ CI (runners éphémères, cache)
        │                                   ├─ lint, tests, build
        │                                   ├─ scan (SAST, dépendances, image), SBOM, signature
        │                                   └─ push registre
        └─▶ Dépôt de config ─▶ GitOps (Argo CD) ─▶ dev → staging → prod (promotion par PR)
                                                         └─ métriques DORA collectées
```

Points à discuter : runners auto-hébergés ou managés, isolation des builds, secrets via OIDC plutôt que clés longues, templates de pipeline réutilisables pour cinquante équipes, coût et temps de build.

### 5. Parler des compromis

Chaque choix a un coût : « Kubernetes managé apporte l'autoscaling mais ajoute de la complexité ; pour deux services, une paire de VM derrière un load balancer suffirait peut-être. » C'est **exactement** ce que l'interviewer veut entendre.

## L'exercice à la maison

Typiquement : « Conteneurise cette application et déploie-la avec un pipeline » ou « Écris le Terraform pour cette architecture ».

Ce qui fait la différence :

- **Ça marche du premier coup** : `make up` ou trois commandes dans le README.
- **README soigné** : prérequis, démarrage, choix, limites, ce que tu ferais avec plus de temps.
- **Historique Git lisible** : des commits atomiques, pas un seul « final ».
- **Qualité visible** : lint, tests, CI qui passe.
- **Respect du temps annoncé** : ne passe pas une semaine sur un exercice de trois heures, documente plutôt la suite.

> [!WARNING]
> Ne mets aucun secret dans le rendu, même factice en apparence. Utilise un `.env.example` et documente les variables. Un mot de passe commité est un point négatif quasi systématique.

## L'entretien comportemental : STAR

Les questions ressemblent à : « Parle-moi d'un incident que tu as géré », « d'un désaccord technique », « d'une erreur que tu as commise ». Réponds avec **STAR** :

| Lettre | Contenu | Exemple condensé |
|---|---|---|
| **S**ituation | Le contexte, en deux phrases | En stage, la CI mettait 40 min et bloquait les PR |
| **T**âche | Ce dont tu étais responsable | Réduire ce temps sans perdre de tests |
| **A**ction | Ce que **tu** as fait, concrètement | Cache des dépendances, parallélisation des tests, image de build dédiée |
| **R**ésultat | Mesurable, plus ce que tu as appris | 12 min ; j'ai appris à mesurer avant d'optimiser |

Prépare **cinq ou six histoires** réutilisables : un incident, une automatisation, un désaccord, une erreur, un apprentissage rapide, une amélioration de process. Pour l'erreur, choisis une vraie erreur et insiste sur ce que tu as changé ensuite (postmortem, garde-fou ajouté).

## Les questions à poser

Tu évalues aussi l'entreprise. Questions qui révèlent beaucoup :

- Comment se passe une mise en production aujourd'hui ? Combien par semaine ?
- Comment sont organisées les astreintes, et comment sont-elles compensées ?
- Quel a été le dernier incident majeur, et que s'est-il passé ensuite ?
- Quelle part du temps de l'équipe part dans le travail manuel répétitif ?
- Comment l'équipe se forme-t-elle (budget formation, certifications, conférences) ?
- À quoi ressembleraient mes trois premiers mois ?

Une équipe qui répond « on n'a pas de postmortem » ou « on déploie le vendredi soir à la main » t'apprend quelque chose d'important.

## Préparation pratique

1. Refais tes propres projets de portfolio de mémoire, et casse-les volontairement pour t'entraîner au diagnostic.
2. Entraîne-toi au troubleshooting en binôme : l'un casse une VM, l'autre répare à voix haute.
3. Fais deux exercices de system design chronométrés sur papier.
4. Écris tes histoires STAR et relis-les à voix haute.
5. La veille : relis l'offre, ton CV et le blog technique de l'entreprise.

## À retenir

- Demande le déroulé du processus dès le premier appel pour préparer chaque étape.
- En troubleshooting, verbalise ta méthode : symptôme, délimitation, chemin, hypothèse, vérification.
- En system design, cadre d'abord, propose simple, puis discute disponibilité, déploiement, observabilité, sécurité et compromis.
- Un exercice à la maison se gagne par un README clair, un démarrage en une commande et le respect du temps.
- Prépare cinq ou six histoires STAR et des questions qui révèlent la maturité de l'équipe.
