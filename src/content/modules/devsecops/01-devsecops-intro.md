---
title: "DevSecOps : intégrer la sécurité dans tout le cycle"
description: "Shift-left et shield-right, modélisation des menaces avec STRIDE, OWASP Top 10 et ASVS, sécurité as code et responsabilité partagée : le cadre mental de toute la piste DevSecOps."
track: devsecops
order: 1
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Expliquer pourquoi la sécurité doit être intégrée à chaque étape du cycle de livraison"
  - "Distinguer les approches shift-left et shield-right et citer un contrôle de chaque côté"
  - "Mener une modélisation de menaces STRIDE simple sur un schéma d'architecture"
  - "Situer l'OWASP Top 10 et l'ASVS et savoir quand utiliser l'un ou l'autre"
  - "Décrire le modèle de responsabilité partagée d'un service cloud ou managé"
prerequisites:
  - demarrer/01-culture-devops
sources:
  - title: "Sécuriser : la démarche globale"
    url: "https://www.stephane-robert.info/docs/securiser/"
    author: "Stéphane Robert"
  - title: "Comprendre les menaces"
    url: "https://www.stephane-robert.info/docs/securiser/menaces/parcours/"
    author: "Stéphane Robert"
  - title: "OWASP Top 10"
    url: "https://owasp.org/www-project-top-ten/"
  - title: "OWASP Application Security Verification Standard (ASVS)"
    url: "https://owasp.org/www-project-application-security-verification-standard/"
  - title: "OWASP Threat Modeling Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html"
videos:
  - title: "DevSecOps expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=devsecops+explication+fran%C3%A7ais"
    lang: fr
  - title: "DevSecOps Explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+devsecops"
    channel: "TechWorld with Nana"
    lang: en
  - title: "STRIDE threat modeling (search)"
    url: "https://www.youtube.com/results?search_query=stride+threat+modeling+tutorial"
    lang: en
quiz:
  - q: "Dans STRIDE, à quelle propriété de sécurité s'oppose la menace « Repudiation » ?"
    options: ["Confidentialité", "Intégrité", "Non-répudiation (traçabilité)", "Disponibilité"]
    answer: 2
    explain: "La répudiation, c'est la capacité d'un acteur à nier une action. On la contre par la non-répudiation : journaux d'audit horodatés, signés et non modifiables."
  - q: "Quel contrôle relève du shield-right plutôt que du shift-left ?"
    options: ["Un hook pre-commit gitleaks", "Une analyse SAST dans la pull request", "Une détection runtime Falco sur le cluster de production", "Une revue de modélisation de menaces en conception"]
    answer: 2
    explain: "Le shield-right protège et détecte en production (WAF, détection runtime, journaux d'audit). Les trois autres agissent tôt, avant le déploiement."
  - q: "Tu dois définir les exigences de sécurité d'une nouvelle API pour un appel d'offres. Quel document OWASP est le plus adapté ?"
    options: ["L'OWASP Top 10, car il est exhaustif", "L'ASVS, car c'est un référentiel d'exigences vérifiables par niveau", "Le Juice Shop", "Le cheat sheet XSS uniquement"]
    answer: 1
    explain: "Le Top 10 est un document de sensibilisation sur les risques les plus fréquents, pas une liste d'exigences. L'ASVS fournit des exigences testables organisées en trois niveaux."
  - q: "Avec un PostgreSQL managé chez un fournisseur cloud, qui est responsable des droits accordés aux utilisateurs de la base ?"
    options: ["Le fournisseur cloud", "Toi, le client", "Personne, c'est automatique", "L'éditeur de PostgreSQL"]
    answer: 1
    explain: "Le fournisseur gère le matériel, l'hyperviseur et souvent les correctifs du moteur. La configuration, les comptes, les droits et les données restent sous ta responsabilité."
---

## Le problème : la sécurité en bout de chaîne

Dans beaucoup d'organisations, la sécurité intervient à la fin : un audit ou un test d'intrusion quelques semaines avant la mise en production. Le rapport arrive avec quarante constats, l'équipe n'a plus le temps de corriger, on signe une dérogation et on livre. Six mois plus tard, la même faille revient dans un autre service.

Ce modèle ne tient pas quand on déploie plusieurs fois par jour. Un audit trimestriel ne peut pas suivre un rythme de livraison continu. Le **DevSecOps** répond à ce décalage : la sécurité devient une propriété du flux de livraison, vérifiée automatiquement à chaque étape, et une responsabilité de toute l'équipe, pas d'un service isolé qui dit non.

> [!IMPORTANT]
> DevSecOps ne veut pas dire « les développeurs font le travail de l'équipe sécurité ». L'équipe sécurité change de rôle : elle fournit des outils, des règles et des garde-fous automatisés, et elle accompagne les équipes plutôt que de valider manuellement chaque livraison.

## Shift-left et shield-right

On représente souvent le cycle de vie comme une ligne qui va de la conception (à gauche) à la production (à droite).

```text
 Conception ─▶ Code ─▶ Build ─▶ Test ─▶ Release ─▶ Déploiement ─▶ Production
 │ menaces    │ SAST    │ SCA     │ DAST   │ signature  │ policy      │ détection runtime
 │ exigences  │ secrets │ SBOM    │        │ provenance │ admission   │ WAF, audit, SIEM
 └──────────── shift-left ──────────────┘               └──── shield-right ────┘
```

- **Shift-left** : détecter le plus tôt possible, là où la correction coûte le moins. Une injection SQL repérée par un outil d'analyse dans la pull request se corrige en dix minutes. La même faille découverte en production impose un correctif d'urgence, une analyse d'impact et parfois une notification à la CNIL.
- **Shield-right** : accepter qu'une partie des problèmes passera quand même, et se donner les moyens de **détecter et réagir** en production : journaux d'audit, détection d'anomalies à l'exécution, pare-feu applicatif, plan de réponse à incident.

Les deux sont nécessaires. Une équipe qui ne fait que du shift-left est aveugle face aux vulnérabilités découvertes après coup (une CVE publiée la semaine dernière sur une bibliothèque déjà en prod). Une équipe qui ne fait que du shield-right éteint des incendies en continu.

## Modéliser les menaces avec STRIDE

La modélisation des menaces répond à quatre questions simples, formulées par Adam Shostack :

1. Sur quoi travaille-t-on ?
2. Qu'est-ce qui peut mal tourner ?
3. Que fait-on contre cela ?
4. Avons-nous fait du bon travail ?

Pour la deuxième question, **STRIDE** fournit une grille de six catégories, chacune opposée à une propriété de sécurité :

| Menace | Propriété violée | Exemple sur `relay` | Contre-mesure |
|---|---|---|---|
| **S**poofing (usurpation) | Authentification | Appeler `POST /api/notes` en se faisant passer pour un autre utilisateur | Authentification forte, jetons signés |
| **T**ampering (altération) | Intégrité | Modifier une note en base via une injection SQL | Requêtes paramétrées, droits minimaux en base |
| **R**epudiation | Non-répudiation | Un administrateur supprime des notes et nie l'avoir fait | Journaux d'audit centralisés et non modifiables |
| **I**nformation disclosure | Confidentialité | `GET /` renvoie trop d'infos internes, `DATABASE_URL` dans les logs | Minimiser les réponses, masquer les secrets dans les logs |
| **D**enial of service | Disponibilité | Flood sur `/api/notes` qui sature PostgreSQL | Limitation de débit, quotas, timeouts |
| **E**levation of privilege | Autorisation | Le conteneur tourne en root et une faille donne un shell root | Utilisateur non privilégié, capabilities supprimées |

En pratique, une séance dure une heure : tu dessines un diagramme de flux de données (acteurs, processus, stockages, flux, **frontières de confiance**), puis tu passes chaque flux qui traverse une frontière au crible des six lettres. Le résultat est une liste de menaces priorisées qui devient des tickets.

```text
[Navigateur] ──HTTPS──▶ ║ [Reverse proxy] ──▶ [relay] ──▶ [(PostgreSQL)]
                        ║                         │
     frontière Internet ║                         └──▶ [(Redis)]
```

> [!TIP]
> Commence petit : une modélisation sur un tableau blanc pour une seule fonctionnalité vaut mieux qu'un document de cinquante pages que personne ne relit. Des outils gratuits comme OWASP Threat Dragon permettent de versionner le diagramme dans Git, à côté du code.

## OWASP Top 10 et ASVS

L'**OWASP** (Open Worldwide Application Security Project) est une fondation qui publie des ressources ouvertes sur la sécurité applicative. Deux documents te serviront constamment :

- **OWASP Top 10** : la liste des dix catégories de risques les plus répandues dans les applications web, mise à jour tous les quelques années à partir de données réelles. On y trouve notamment le contrôle d'accès défaillant, les défaillances cryptographiques, les injections, les mauvaises configurations de sécurité et les composants vulnérables ou obsolètes. C'est un outil de **sensibilisation** : il dit où regarder en priorité.
- **ASVS** (Application Security Verification Standard) : un référentiel de plusieurs centaines d'**exigences vérifiables**, regroupées par domaine (authentification, gestion de session, validation des entrées, journalisation…) et par niveau. Le niveau 1 vise une protection de base testable en boîte noire, le niveau 2 convient à la plupart des applications qui traitent des données sensibles, le niveau 3 aux applications critiques.

Règle simple : le Top 10 pour former et prioriser, l'ASVS pour spécifier, tester et prouver.

> [!WARNING]
> « Conforme OWASP Top 10 » ne veut rien dire : ce n'est pas un standard de conformité. Si un client ou un auditeur te le demande, propose plutôt un niveau ASVS cible.

## La sécurité as code

Comme l'infrastructure, la sécurité se décrit dans des fichiers versionnés, relus en pull request et appliqués automatiquement :

| Domaine | Exemples d'outils | Où ça s'exécute |
|---|---|---|
| Détection de secrets | gitleaks, trufflehog | pre-commit, CI |
| Analyse du code (SAST) | Semgrep, CodeQL | CI, IDE |
| Dépendances (SCA) | Trivy, Grype, Dependabot | CI, registre |
| Infrastructure (IaC) | Checkov, Trivy config | CI |
| Politiques | OPA/Rego, Kyverno | CI, admission Kubernetes |
| Durcissement | Ansible, benchmarks CIS | provisionnement |

L'intérêt est double : chaque règle est **reproductible et auditable** (qui l'a changée, quand, pourquoi), et elle s'applique à toutes les équipes sans dépendre de la vigilance de chacun. Tu construiras cette chaîne pas à pas dans les labs de cette piste, autour de `relay`.

## La responsabilité partagée

Dès que tu utilises un service géré par quelqu'un d'autre, la sécurité se répartit entre lui et toi. Le découpage dépend du niveau de service :

| Couche | On-premise | IaaS (VM) | PaaS / base managée | SaaS |
|---|---|---|---|---|
| Datacenter, matériel | Toi | Fournisseur | Fournisseur | Fournisseur |
| Système d'exploitation | Toi | **Toi** | Fournisseur | Fournisseur |
| Runtime, middleware | Toi | Toi | Fournisseur | Fournisseur |
| Configuration, identités, droits | Toi | Toi | **Toi** | **Toi** |
| Données | Toi | Toi | Toi | Toi |

La dernière ligne ne change jamais : **tes données et les droits qui y donnent accès restent ta responsabilité**. Une grande partie des fuites dans le cloud vient d'un stockage objet laissé public ou d'une clé d'accès poussée sur GitHub, pas d'une faille du fournisseur.

Le même raisonnement s'applique en interne : sur un cluster Kubernetes fourni par une équipe plateforme, cette équipe durcit les nœuds et le plan de contrôle, mais l'image de ton conteneur, ses dépendances et ses secrets restent à ta charge.

## Mesurer sans paralyser

Un dernier piège : empiler des scanners qui bloquent tout. Si chaque pull request est rejetée pour cinquante alertes de sévérité moyenne dont la moitié sont des faux positifs, l'équipe contournera les contrôles. Démarre en mode **observation** (rapport sans blocage), mesure le volume, ajuste les règles, puis bloque uniquement sur les critères clairs : secret détecté, vulnérabilité critique avec correctif disponible, image non signée.

## À retenir

- Le DevSecOps intègre la sécurité dans le flux de livraison, automatisée et partagée par toute l'équipe.
- Shift-left réduit le coût de correction, shield-right détecte ce qui passe malgré tout : il faut les deux.
- STRIDE donne six questions systématiques à poser à chaque flux qui traverse une frontière de confiance.
- Le Top 10 OWASP sert à sensibiliser, l'ASVS à spécifier et vérifier des exigences.
- Quel que soit le service, tes données, tes identités et tes droits restent sous ta responsabilité.
