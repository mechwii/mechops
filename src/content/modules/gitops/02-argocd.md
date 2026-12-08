---
title: "Argo CD : architecture, Applications et politiques de synchronisation"
description: "Comprendre Argo CD de l'intérieur : composants, ressource Application, sync automatique avec prune et selfHeal, statuts de santé, sync waves et hooks, interface et CLI."
track: gitops
order: 2
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Décrire le rôle de chaque composant d'Argo CD"
  - "Écrire une ressource Application avec une politique de synchronisation adaptée"
  - "Interpréter les statuts de synchronisation et de santé"
  - "Ordonner un déploiement avec sync waves et hooks"
prerequisites:
  - "gitops/01-principes-gitops"
sources:
  - title: "Argo CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/argocd/parcours/"
    author: "Stéphane Robert"
  - title: "Argo CD — Architectural overview"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/"
  - title: "Argo CD — Automated sync policy"
    url: "https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/"
  - title: "Argo CD — Sync phases and waves"
    url: "https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/"
  - title: "Argo CD — Resource health"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/health/"
videos:
  - title: "Argo CD tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+argocd"
    channel: "Xavki"
    lang: fr
  - title: "Argo CD tutorial (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+argocd+tutorial"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Quel composant d'Argo CD transforme le contenu Git (Kustomize, Helm, YAML) en manifestes ?"
    options: ["argocd-server", "argocd-repo-server", "argocd-application-controller", "redis"]
    answer: 1
    explain: "Le repo-server clone les dépôts et génère les manifestes. Le contrôleur compare ces manifestes à l'état du cluster et applique les changements."
  - q: "Avec « automated: {} » sans prune, tu supprimes service.yaml de Git. Que devient le Service ?"
    options: ["Il est supprimé", "Il reste dans le cluster ; l'application signale une ressource à élaguer", "Argo CD plante", "Il est recréé"]
    answer: 1
    explain: "Par sécurité, la synchronisation automatique ne supprime rien sans prune: true. La ressource apparaît comme devant être élaguée (OutOfSync)."
  - q: "Un Job de migration doit s'exécuter avant la mise à jour du Deployment. Quelle annotation ?"
    options: ["argocd.argoproj.io/hook: PreSync", "argocd.argoproj.io/sync-wave: \"10\"", "argocd.argoproj.io/hook: PostSync", "argocd.argoproj.io/compare-options: IgnoreExtraneous"]
    answer: 0
    explain: "Un hook PreSync s'exécute avant l'application des manifestes ; si le Job échoue, la synchronisation s'arrête."
  - q: "Une application est Synced mais Degraded. Qu'est-ce que ça signifie ?"
    options: ["Git et le cluster divergent", "Le cluster correspond à Git, mais une ressource ne fonctionne pas (pods en échec, rollout bloqué)", "Argo CD n'arrive pas à lire Git", "L'application est en cours de suppression"]
    answer: 1
    explain: "Synchronisation et santé sont deux axes indépendants : on peut appliquer fidèlement un manifeste dont l'image ne démarre pas."
---

## Le problème de départ

Tu as compris le principe du GitOps. Argo CD, projet diplômé de la CNCF, en est l'implémentation la plus utilisée, notamment pour son interface web qui rend visible l'état de chaque application. Pour l'utiliser correctement, il faut comprendre ses composants, sa ressource centrale `Application`, et la différence entre « synchronisé » et « en bonne santé ».

## Architecture

Argo CD s'installe dans un namespace (`argocd` par convention) et se compose de plusieurs services :

| Composant | Rôle |
|---|---|
| `argocd-server` | API gRPC/REST, interface web, authentification. Ce que la CLI et le navigateur contactent |
| `argocd-repo-server` | Clone les dépôts, génère les manifestes (YAML brut, Kustomize, Helm, plugins), met le résultat en cache |
| `argocd-application-controller` | Contrôleur Kubernetes : compare l'état désiré (rendu par le repo-server) et l'état réel, synchronise, calcule la santé |
| `argocd-applicationset-controller` | Génère des Applications à partir de modèles (leçon multi-environnements) |
| `argocd-redis` | Cache |
| `argocd-dex-server` | Fédération d'identité (SSO via OIDC, GitHub, LDAP...) |
| `argocd-notifications-controller` | Notifications (Slack, e-mail, webhook) sur les événements de synchronisation |

```text
 Git ◀── clone ── repo-server ── manifestes ──▶ application-controller ── apply ──▶ API Kubernetes
                                                  ▲
 navigateur / CLI ──▶ argocd-server ── lit/écrit les CRD Application ──┘
```

Tout l'état d'Argo CD est stocké dans Kubernetes : les applications sont des ressources personnalisées, les dépôts et clusters déclarés sont des Secrets, la configuration est dans des ConfigMaps (`argocd-cm`, `argocd-rbac-cm`). On peut donc gérer Argo CD lui-même en GitOps.

## La ressource Application

Une `Application` relie une **source** (dépôt, révision, chemin) à une **destination** (cluster, namespace) :

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: relay
  namespace: argocd
  finalizers:
    - resources-finalizer.argocd.argoproj.io   # supprimer l'app supprime ses ressources
spec:
  project: default
  source:
    repoURL: https://github.com/mon-pseudo/relay-gitops.git
    targetRevision: main          # branche, tag ou SHA
    path: apps/relay/base         # Kustomize détecté via kustomization.yaml
  destination:
    server: https://kubernetes.default.svc   # le cluster où tourne Argo CD
    namespace: relay
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
      - PruneLast=true
    retry:
      limit: 3
      backoff: { duration: 10s, factor: 2, maxDuration: 2m }
```

Argo CD détecte le type de source : un `kustomization.yaml` déclenche Kustomize, un `Chart.yaml` déclenche Helm (avec `spec.source.helm.valueFiles` ou `values` pour les valeurs), sinon les fichiers YAML du dossier sont appliqués tels quels (`directory.recurse: true` pour les sous-dossiers). Plusieurs sources sont possibles avec `spec.sources`, par exemple un chart Helm public et un fichier de valeurs dans ton dépôt.

## Les politiques de synchronisation

| Réglage | Effet | Quand l'activer |
|---|---|---|
| Aucun `automated` | Argo CD détecte l'écart (OutOfSync) mais attend un clic ou `argocd app sync` | Prod très sensible, phase de découverte |
| `automated: {}` | Applique automatiquement les nouveaux commits | Cas général |
| `prune: true` | Supprime du cluster les ressources retirées de Git | Presque toujours, sinon les ressources orphelines s'accumulent |
| `selfHeal: true` | Annule les modifications faites directement dans le cluster | Dès que l'équipe est à l'aise avec le modèle |
| `allowEmpty: true` | Autorise une synchronisation qui supprimerait toutes les ressources | Rarement ; protège d'un dossier vidé par erreur |

Options de synchronisation utiles (`syncOptions`) : `CreateNamespace=true`, `PruneLast=true` (élaguer après avoir appliqué le reste), `ServerSideApply=true` (gros CRD, cohabitation avec d'autres outils), `ApplyOutOfSyncOnly=true` (grosses applications). L'annotation `argocd.argoproj.io/sync-options: Prune=false` protège une ressource précise de la suppression, par exemple un PersistentVolumeClaim.

Argo CD interroge les dépôts environ toutes les trois minutes par défaut. Pour une réaction immédiate, configure un webhook de la forge vers `https://<argocd>/api/webhook`.

## Synchronisation et santé : deux axes

Chaque application a deux statuts indépendants :

- **Sync status** : `Synced` (le cluster correspond à Git) ou `OutOfSync`.
- **Health status** : `Healthy`, `Progressing` (rollout en cours), `Degraded` (échec : pods en CrashLoopBackOff, délai de déploiement dépassé), `Suspended`, `Missing` (ressource attendue absente), `Unknown`.

Argo CD sait évaluer la santé des ressources standard (un Deployment est `Healthy` quand son rollout est terminé et ses pods disponibles, un Service de type LoadBalancer quand il a une adresse, un Ingress idem). Pour tes CRD, tu peux écrire des vérifications de santé personnalisées en Lua dans `argocd-cm`.

> [!TIP]
> `Synced` + `Degraded` est le cas classique d'une nouvelle image qui ne démarre pas : Git a bien été appliqué, mais l'application ne fonctionne pas. Le retour arrière se fait par `git revert` (avec auto-sync, `argocd app rollback` est refusé, puisque Git reste la source de vérité).

## Sync waves et hooks

Par défaut, Argo CD applique les ressources dans un ordre raisonnable (namespaces, puis CRD, puis ConfigMaps et Secrets, puis workloads). Pour imposer un ordre, utilise les **vagues** :

```yaml
metadata:
  annotations:
    argocd.argoproj.io/sync-wave: "-1"   # appliqué avant la vague 0 (défaut)
```

Argo CD applique une vague, attend que ses ressources soient saines, puis passe à la suivante.

Les **hooks** sont des ressources (souvent des Jobs) exécutées à une phase précise :

| Phase | Moment | Usage |
|---|---|---|
| `PreSync` | Avant l'application des manifestes | Migration de base, sauvegarde |
| `Sync` | Avec les manifestes, après les PreSync | Tâches complexes |
| `PostSync` | Après une synchronisation réussie et saine | Tests de fumée, notification |
| `SyncFail` | Si la synchronisation échoue | Nettoyage, alerte |

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: relay-migrate
  annotations:
    argocd.argoproj.io/hook: PreSync
    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation,HookSucceeded
spec:
  backoffLimit: 1
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: ghcr.io/mon-pseudo/relay:0.2.0
          command: ["python", "-m", "relay.migrate"]   # commande d'exemple
```

`hook-delete-policy` évite l'accumulation de Jobs et les conflits de nom à la synchronisation suivante.

## Interface et CLI

L'interface web montre l'arbre des ressources de chaque application, les diffs, les logs des pods et l'historique. La CLI `argocd` couvre les mêmes besoins, et se scripte :

```bash
argocd login localhost:8443 --username admin --insecure   # lab local uniquement
argocd app list
argocd app get relay                  # statuts, ressources, dernière révision
argocd app diff relay                 # écart entre Git et le cluster
argocd app sync relay                 # synchroniser maintenant
argocd app history relay              # révisions déployées
argocd app set relay --sync-policy none   # suspendre l'auto-sync pendant un incident
argocd app wait relay --health --timeout 120
```

Tout ce que fait la CLI peut s'exprimer en YAML : pour un usage en équipe, préfère des `Application` versionnées dans Git (voire une application racine qui les contient toutes, le motif *app of apps*) plutôt que des `argocd app create` ponctuels.

> [!WARNING]
> Le compte `admin` et son mot de passe initial (secret `argocd-initial-admin-secret`) sont faits pour démarrer. En équipe, configure le SSO, crée des rôles dans `argocd-rbac-cm`, puis désactive `admin`. Ne publie jamais l'interface sur Internet sans authentification forte.

## À retenir

- Argo CD = repo-server (rend les manifestes) + application-controller (compare et applique) + server (API, UI, SSO).
- Une `Application` relie source Git et destination ; Kustomize et Helm sont détectés automatiquement.
- `automated` applique, `prune` supprime ce qui sort de Git, `selfHeal` annule les modifications manuelles.
- Synchronisation et santé sont indépendantes : `Synced` + `Degraded` se corrige par un commit.
- Sync waves et hooks (`PreSync`, `PostSync`...) ordonnent migrations et vérifications.
