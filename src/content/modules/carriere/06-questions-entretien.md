---
title: "60 questions d'entretien DevOps et leurs réponses"
description: "Soixante questions fréquentes en entretien DevOps, classées par domaine (Linux, réseau, Git, Docker, Kubernetes, CI/CD, IaC, observabilité, sécurité, cloud), avec une réponse modèle concise à dérouler."
track: carriere
order: 6
kind: lesson
level: avance
duration: 45
objectives:
  - "Répondre de façon structurée aux questions techniques les plus fréquentes"
  - "Repérer tes domaines faibles et cibler tes révisions"
  - "Illustrer chaque réponse par un exemple tiré de tes propres projets"
prerequisites:
  - carriere/05-entretiens-techniques
sources:
  - title: "Certifications DevOps et Cloud"
    url: "https://www.stephane-robert.info/certifications/"
    author: "Stéphane Robert"
  - title: "devops-exercises (bregman-arie)"
    url: "https://github.com/bregman-arie/devops-exercises"
  - title: "Documentation Kubernetes (FR)"
    url: "https://kubernetes.io/fr/docs/home/"
  - title: "roadmap.sh — DevOps"
    url: "https://roadmap.sh/devops"
videos:
  - title: "Questions d'entretien DevOps (recherche)"
    url: "https://www.youtube.com/results?search_query=questions+entretien+devops"
    lang: fr
  - title: "DevOps interview questions (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+devops+interview+questions"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Un pod est en CrashLoopBackOff. Quelle commande donne le plus vite la cause probable ?"
    options: ["kubectl get nodes", "kubectl logs <pod> --previous", "kubectl apply -f .", "kubectl top nodes"]
    answer: 1
    explain: "Le conteneur redémarre en boucle : les logs de l'instance précédente (--previous) contiennent généralement l'erreur qui l'a fait planter."
  - q: "Que se passe-t-il si deux personnes lancent terraform apply en même temps sur un état distant avec verrouillage ?"
    options: ["Les deux réussissent", "Le second est bloqué par le verrou d'état", "L'état est fusionné", "Terraform détruit les ressources"]
    answer: 1
    explain: "Le backend pose un verrou pendant l'opération ; la seconde exécution échoue ou attend tant que le verrou n'est pas libéré."
  - q: "Quelle différence entre liveness et readiness probe est correcte ?"
    options: ["Aucune, ce sont des synonymes", "Un échec de liveness redémarre le conteneur ; un échec de readiness le retire des endpoints du Service", "La readiness redémarre le pod", "La liveness ne s'applique qu'aux StatefulSets"]
    answer: 1
    explain: "La readiness gère le trafic, la liveness gère le redémarrage. Confondre les deux provoque des redémarrages en cascade quand une dépendance est lente."
  - q: "Pourquoi une alerte sur le burn rate d'un SLO vaut-elle mieux qu'une alerte « CPU > 80 % » ?"
    options: ["Elle est plus simple à écrire", "Elle se déclenche sur un impact utilisateur réel et sa vitesse, pas sur une cause supposée", "Elle ne se déclenche jamais", "Le CPU n'est pas mesurable"]
    answer: 1
    explain: "Un CPU élevé n'est pas forcément un problème. Le burn rate mesure à quelle vitesse on consomme le budget d'erreur, donc l'impact réel."
---

## Comment utiliser cette page

Lis la question, **réponds à voix haute** avant d'ouvrir la réponse, puis compare. Les réponses sont volontairement courtes : en entretien, donne d'abord l'essentiel en trente secondes, puis enrichis avec un exemple tiré de **tes** projets (« dans mon projet relay-platform, j'ai... »). Note les questions où tu as hésité : ce sont tes révisions de la semaine.

> [!TIP]
> Un « je ne sais pas, mais voici comment je chercherais » vaut mieux qu'une réponse inventée. Les interviewers creusent jusqu'à trouver ta limite : ils évaluent surtout ta façon de raisonner une fois arrivé là.

## Linux

<details>
<summary>1. Comment trouves-tu ce qui remplit un disque ?</summary>

`df -h` pour le système de fichiers concerné, puis `du -xh --max-depth=1 / | sort -h` en descendant. Si `df` dit plein mais `du` ne trouve rien, un fichier supprimé est encore ouvert : `lsof +L1`, puis redémarrer le processus. Vérifie aussi les inodes avec `df -i`.

</details>

<details>
<summary>2. Différence entre un processus et un thread ?</summary>

Un processus a son propre espace mémoire ; les threads d'un même processus partagent la mémoire et les descripteurs de fichiers. Un crash de thread peut faire tomber tout le processus.

</details>

<details>
<summary>3. Que signifie la load average ?</summary>

Le nombre moyen de tâches en exécution ou en attente (CPU ou I/O non interruptible) sur 1, 5 et 15 minutes. À comparer au nombre de cœurs : 8 sur une machine à 8 cœurs, c'est saturé mais pas forcément anormal.

</details>

<details>
<summary>4. Un service systemd ne démarre pas : ta démarche ?</summary>

`systemctl status <svc>`, puis `journalctl -u <svc> -n 100 --no-pager`. Vérifier le fichier d'unité (`systemctl cat`), l'utilisateur, les droits, le port (`ss -ltnp`), les variables d'environnement. Après modification : `systemctl daemon-reload`.

</details>

<details>
<summary>5. Que fait `chmod 750` sur un répertoire ?</summary>

Propriétaire : lecture, écriture, traversée. Groupe : lecture et traversée. Autres : rien. Sur un répertoire, `x` permet d'y entrer et `r` d'en lister le contenu.

</details>

<details>
<summary>6. Différence entre SIGTERM et SIGKILL ?</summary>

SIGTERM (15) demande l'arrêt : le processus peut nettoyer et finir ses requêtes. SIGKILL (9) le tue sans possibilité de réagir. On envoie toujours SIGTERM d'abord, c'est ce que font Docker et Kubernetes avant le délai de grâce.

</details>

<details>
<summary>7. Qu'est-ce qu'un processus zombie ?</summary>

Un processus terminé dont le parent n'a pas récupéré le code de sortie (`wait`). Il ne consomme presque rien mais occupe une entrée dans la table des processus. On corrige le parent ; dans un conteneur, on utilise un init comme `tini` en PID 1.

</details>

<details>
<summary>8. Comment sécurises-tu un serveur SSH ?</summary>

Authentification par clé uniquement (`PasswordAuthentication no`), pas de connexion root directe, utilisateurs autorisés explicitement, fail2ban ou équivalent, accès via un bastion, mises à jour automatiques de sécurité, journalisation centralisée.

</details>

## Réseau

<details>
<summary>9. Que se passe-t-il quand tu tapes une URL dans le navigateur ?</summary>

Résolution DNS, connexion TCP (handshake), négociation TLS (certificat vérifié), requête HTTP, traitement côté serveur (load balancer, proxy, application, base), réponse, rendu. Adapte la profondeur à ce qui intéresse l'interviewer.

</details>

<details>
<summary>10. TCP ou UDP ?</summary>

TCP : connexion, ordre garanti, retransmission, contrôle de congestion (HTTP/1.1, HTTP/2, SSH). UDP : sans connexion, sans garantie, plus léger (DNS, streaming, QUIC sur lequel repose HTTP/3).

</details>

<details>
<summary>11. Comment diagnostiques-tu un problème DNS ?</summary>

`dig nom.exemple.com` (réponse, TTL, serveur interrogé), `dig @8.8.8.8` pour comparer avec un résolveur public, `dig +trace` pour suivre la délégation, vérifier `/etc/resolv.conf` et le cache local. Penser au TTL après un changement.

</details>

<details>
<summary>12. Différence entre un load balancer L4 et L7 ?</summary>

L4 répartit au niveau TCP/UDP sans lire le contenu : rapide, simple. L7 lit HTTP : routage par chemin ou en-tête, terminaison TLS, réécriture, sessions. Un Ingress Kubernetes est un L7.

</details>

<details>
<summary>13. Que représente 10.0.0.0/16 ?</summary>

Un réseau privé dont les 16 premiers bits sont fixes : 65 536 adresses (moins celles réservées). Découpé en /24, il donne 256 sous-réseaux de 256 adresses.

</details>

<details>
<summary>14. Une 502 et une 504, quelle différence ?</summary>

502 Bad Gateway : le proxy a reçu une réponse invalide ou une connexion refusée de l'upstream. 504 Gateway Timeout : l'upstream n'a pas répondu dans le délai. La première fait penser à un service arrêté, la seconde à un service lent.

</details>

## Git

<details>
<summary>15. Merge ou rebase ?</summary>

Merge conserve l'historique réel avec un commit de fusion. Rebase réécrit tes commits au-dessus de la branche cible pour un historique linéaire. Règle : on ne rebase jamais une branche partagée déjà poussée.

</details>

<details>
<summary>16. Tu as commité un secret : que fais-tu ?</summary>

D'abord **révoquer** le secret, car il est compromis dès le push. Ensuite réécrire l'historique (`git filter-repo`), forcer le push, prévenir l'équipe, et ajouter un hook gitleaks pour éviter la récidive.

</details>

<details>
<summary>17. `git reset` ou `git revert` ?</summary>

`reset` déplace la branche et réécrit l'historique local ; `revert` crée un commit qui annule un commit précédent. Sur une branche partagée, on utilise `revert`.

</details>

<details>
<summary>18. Quelle stratégie de branches recommandes-tu ?</summary>

Pour une équipe qui livre souvent : trunk-based, branches courtes, revue par PR, CI obligatoire, feature flags. GitFlow convient à des cycles de release longs et versionnés, mais alourdit l'intégration continue.

</details>

<details>
<summary>19. À quoi servent les Conventional Commits ?</summary>

Un format de message (`feat:`, `fix:`, `chore:`...) qui rend l'historique lisible et permet d'automatiser le versionnement sémantique et le changelog (release-please, semantic-release).

</details>

## Docker

<details>
<summary>20. Différence entre une image et un conteneur ?</summary>

L'image est un modèle immuable composé de couches. Le conteneur est une instance en cours d'exécution de cette image, avec une couche inscriptible éphémère par-dessus.

</details>

<details>
<summary>21. Comment réduis-tu la taille d'une image ?</summary>

Build multi-stage, image de base minimale (slim, distroless, alpine si compatible), `.dockerignore`, regroupement et nettoyage dans les mêmes couches, pas d'outils de build dans l'image finale.

</details>

<details>
<summary>22. CMD ou ENTRYPOINT ?</summary>

`ENTRYPOINT` définit l'exécutable, `CMD` ses arguments par défaut, remplaçables à l'exécution. Utilise la forme exec (tableau JSON) pour que le processus soit PID 1 et reçoive les signaux.

</details>

<details>
<summary>23. Pourquoi ne pas lancer un conteneur en root ?</summary>

En cas d'évasion ou de montage mal maîtrisé, root dans le conteneur peut devenir dangereux sur l'hôte. On définit `USER` dans le Dockerfile, on retire les capabilities inutiles et on utilise un système de fichiers en lecture seule si possible.

</details>

<details>
<summary>24. Comment persister les données d'un conteneur ?</summary>

Avec un volume nommé (géré par Docker) ou un bind mount (répertoire de l'hôte). La couche inscriptible du conteneur disparaît avec lui.

</details>

<details>
<summary>25. Comment l'ordre des instructions influence-t-il le cache de build ?</summary>

Le cache est invalidé à partir de la première couche modifiée. On copie d'abord les fichiers de dépendances et on les installe, puis on copie le code : un changement de code ne réinstalle pas les dépendances.

</details>

## Kubernetes

<details>
<summary>26. Que se passe-t-il quand tu fais `kubectl apply` d'un Deployment ?</summary>

L'API server valide et stocke l'objet dans etcd ; le contrôleur de Deployment crée un ReplicaSet, qui crée les pods ; le scheduler les place sur des nœuds ; le kubelet de chaque nœud démarre les conteneurs via le runtime.

</details>

<details>
<summary>27. Deployment, StatefulSet, DaemonSet : quand utiliser chacun ?</summary>

Deployment pour les applications sans état. StatefulSet pour une identité réseau et un stockage stables par pod (bases, files de messages). DaemonSet pour un pod par nœud (agents de logs, de monitoring).

</details>

<details>
<summary>28. Les types de Service ?</summary>

ClusterIP (interne), NodePort (port ouvert sur chaque nœud), LoadBalancer (load balancer externe fourni par le cloud ou MetalLB), ExternalName (alias DNS). L'Ingress ou la Gateway API ajoutent le routage HTTP.

</details>

<details>
<summary>29. Liveness, readiness, startup probes ?</summary>

Readiness : le pod reçoit-il du trafic ? Liveness : faut-il redémarrer le conteneur ? Startup : protéger une application lente à démarrer des deux autres. Ne mets pas la base de données dans la liveness.

</details>

<details>
<summary>30. Requests et limits ?</summary>

Les requests servent au placement et garantissent une part de ressources ; les limits plafonnent. Dépasser la limite mémoire provoque un OOMKill, dépasser la limite CPU provoque du throttling.

</details>

<details>
<summary>31. Un pod est en Pending : pourquoi ?</summary>

`kubectl describe pod` et ses événements : ressources insuffisantes, taints sans tolérance, affinités impossibles, PVC non lié, quota atteint.

</details>

<details>
<summary>32. Comment gères-tu les secrets dans Kubernetes ?</summary>

Les Secrets natifs sont seulement encodés en base64 : on active le chiffrement au repos d'etcd, on restreint l'accès par RBAC, et on les alimente depuis un coffre (External Secrets Operator, Vault) ou on les chiffre dans Git (SOPS, Sealed Secrets).

</details>

<details>
<summary>33. Comment fais-tu un déploiement sans interruption ?</summary>

Rolling update avec `maxUnavailable: 0`, readiness probe correcte, arrêt propre sur SIGTERM, PodDisruptionBudget, plusieurs réplicas répartis sur plusieurs nœuds.

</details>

## CI/CD

<details>
<summary>34. Intégration continue, livraison continue, déploiement continu ?</summary>

CI : chaque changement est intégré et testé automatiquement. Livraison continue : chaque version validée est prête à partir en production, sur décision humaine. Déploiement continu : elle part automatiquement.

</details>

<details>
<summary>35. Quelles étapes mets-tu dans un pipeline ?</summary>

Lint, tests unitaires, build, scan (code, dépendances, image), tests d'intégration, publication de l'artefact versionné, déploiement en staging, tests de fumée, promotion en production.

</details>

<details>
<summary>36. Comment accélères-tu un pipeline lent ?</summary>

Mesurer d'abord quelle étape coûte. Puis : cache de dépendances et de couches Docker, parallélisation, exécution seulement des jobs concernés par les fichiers modifiés, runners plus puissants.

</details>

<details>
<summary>37. Comment la CI accède-t-elle au cloud sans clé longue durée ?</summary>

Par fédération OIDC : le fournisseur de CI émet un jeton signé, le cloud l'échange contre des identifiants temporaires liés à un rôle restreint au dépôt et à la branche.

</details>

<details>
<summary>38. Blue/green ou canary ?</summary>

Blue/green : deux environnements complets, bascule instantanée et rollback immédiat, au prix du double de ressources. Canary : une fraction du trafic sur la nouvelle version, élargie si les métriques restent bonnes.

</details>

## Terraform

<details>
<summary>39. À quoi sert le state ?</summary>

Il associe les ressources déclarées aux objets réels, stocke leurs attributs et permet de calculer le plan. En équipe, il va dans un backend distant avec verrouillage et chiffrement, car il peut contenir des secrets.

</details>

<details>
<summary>40. Que fait `terraform plan` ?</summary>

Il rafraîchit l'état, compare la configuration à la réalité et affiche les créations, modifications et destructions prévues, sans rien changer. En CI, on publie le plan dans la pull request.

</details>

<details>
<summary>41. Qu'est-ce que la dérive et comment la gères-tu ?</summary>

Un écart entre le code et l'infra réelle, souvent dû à une modification manuelle. On la détecte avec un `plan` programmé, puis on corrige le code ou on réapplique, et on retire les droits d'écriture manuels.

</details>

<details>
<summary>42. Comment structures-tu un projet Terraform multi-environnements ?</summary>

Des modules réutilisables versionnés, et un répertoire ou une configuration racine par environnement avec son propre state. Les workspaces conviennent aux environnements très similaires.

</details>

<details>
<summary>43. `count` ou `for_each` ?</summary>

`for_each` indexe par clé : retirer un élément ne décale pas les autres. `count` indexe par position : supprimer un élément du milieu provoque des recréations. On préfère `for_each` pour les collections.

</details>

## Ansible

<details>
<summary>44. Que signifie idempotent pour un playbook ?</summary>

Le relancer sur un système déjà conforme ne change rien et rapporte `changed=0`. On utilise les modules plutôt que `shell`, ou on encadre `shell` avec `creates`, `changed_when`.

</details>

<details>
<summary>45. Rôle ou playbook ?</summary>

Un playbook associe des hôtes à des tâches. Un rôle est une unité réutilisable (tâches, handlers, templates, variables par défaut) qu'on appelle depuis plusieurs playbooks et qu'on teste isolément avec Molecule.

</details>

<details>
<summary>46. À quoi servent les handlers ?</summary>

Ils s'exécutent une seule fois en fin de play, seulement si une tâche les a notifiés : typiquement redémarrer Nginx après un changement de configuration.

</details>

<details>
<summary>47. Comment protèges-tu les secrets dans Ansible ?</summary>

Ansible Vault pour chiffrer les fichiers de variables, ou un lookup vers un coffre externe. Avec `no_log: true` sur les tâches sensibles pour éviter de les afficher.

</details>

## Observabilité

<details>
<summary>48. Monitoring et observabilité, quelle différence ?</summary>

Le monitoring surveille des indicateurs connus à l'avance. L'observabilité permet de comprendre un comportement imprévu grâce aux métriques, logs et traces corrélés.

</details>

<details>
<summary>49. SLI, SLO, SLA ?</summary>

SLI : l'indicateur mesuré (part de requêtes réussies). SLO : l'objectif interne (99,5 % sur 30 jours). SLA : l'engagement contractuel, avec pénalités, toujours moins strict que le SLO.

</details>

<details>
<summary>50. Qu'est-ce qu'un error budget ?</summary>

La part d'échec autorisée par le SLO : avec 99,5 % sur 30 jours, environ 3 h 36 d'indisponibilité. Tant qu'il reste du budget, on livre ; s'il est épuisé, on priorise la fiabilité.

</details>

<details>
<summary>51. Méthodes RED et USE ?</summary>

RED pour les services : Rate, Errors, Duration. USE pour les ressources : Utilization, Saturation, Errors. RED dit si les utilisateurs souffrent, USE aide à trouver quelle ressource en est la cause.

</details>

<details>
<summary>52. Qu'est-ce qu'une bonne alerte ?</summary>

Elle signale un impact utilisateur, demande une action humaine, contient un lien vers un runbook et un tableau de bord. Tout le reste va dans un ticket ou un dashboard, pas dans le téléphone d'astreinte.

</details>

## Sécurité

<details>
<summary>53. Que signifie « shift left » ?</summary>

Déplacer les contrôles de sécurité au plus tôt : hooks pre-commit, SAST et scan de dépendances en CI, revue des manifestes, plutôt qu'un audit juste avant la production.

</details>

<details>
<summary>54. Qu'est-ce qu'une SBOM et pourquoi en produire une ?</summary>

Un inventaire des composants d'un logiciel (formats SPDX ou CycloneDX). Quand une nouvelle CVE sort, elle permet de savoir en quelques minutes quelles images sont concernées.

</details>

<details>
<summary>55. Pourquoi signer les images ?</summary>

Pour prouver qui a construit l'image et qu'elle n'a pas été modifiée. Avec Cosign en mode keyless et une politique d'admission (Kyverno), le cluster refuse les images non signées par ton pipeline.

</details>

<details>
<summary>56. Le principe du moindre privilège, concrètement ?</summary>

Chaque identité (humain, pipeline, pod) n'a que les droits nécessaires, pour la durée nécessaire : rôles IAM restreints, RBAC par namespace, ServiceAccount dédié par application, pas de `cluster-admin` par défaut.

</details>

## Cloud

<details>
<summary>57. Région et zone de disponibilité ?</summary>

Une région est une zone géographique ; elle contient plusieurs zones de disponibilité, des datacenters isolés. On répartit sur plusieurs zones pour la haute disponibilité, sur plusieurs régions pour la reprise après sinistre.

</details>

<details>
<summary>58. Comment maîtrises-tu les coûts cloud ?</summary>

Alertes budgétaires, étiquetage systématique des ressources, extinction des environnements hors usage, dimensionnement à partir des métriques, engagements ou instances interruptibles quand c'est adapté, nettoyage des ressources orphelines.

</details>

<details>
<summary>59. IaaS, PaaS, SaaS ?</summary>

IaaS : tu gères l'OS et au-dessus (VM). PaaS : tu fournis le code ou le conteneur, le fournisseur gère le reste. SaaS : tu consommes le logiciel. Plus on monte, moins on opère, moins on contrôle.

</details>

<details>
<summary>60. Pourquoi parle-t-on de cloud souverain en France et en Suisse ?</summary>

Pour soumettre certaines données à des exigences de localisation et d'immunité aux lois extraterritoriales. En France, la qualification SecNumCloud de l'ANSSI sert de référence pour les données sensibles du secteur public et des opérateurs régulés.

</details>

## À retenir

- Réponds d'abord en trente secondes, puis illustre avec un exemple tiré de tes projets.
- Les questions de diagnostic (disque, 502, Pending, CrashLoopBackOff) reviennent dans presque tous les entretiens.
- Pour chaque outil, sache expliquer le pourquoi et les compromis, pas seulement le comment.
- Assume tes limites : explique comment tu chercherais plutôt que d'inventer.
- Relis cette page en t'enregistrant : tes hésitations dessinent ton plan de révision.
