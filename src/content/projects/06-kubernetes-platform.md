---
title: "relay sur Kubernetes, prêt pour la production"
description: "Déployer relay sur un cluster kind ou k3s avec un chart Helm maison, Ingress TLS, PostgreSQL en StatefulSet, autoscaling HPA, NetworkPolicies et RBAC au moindre privilège."
order: 6
level: avance
duration: "3 semaines"
repo: "relay-k8s"
tracks: ["kubernetes"]
stack: ["Kubernetes", "kind ou k3s", "Helm", "ingress-nginx ou Traefik", "cert-manager", "PostgreSQL", "metrics-server", "Calico ou Cilium", "kubeconform", "helm unittest"]
deliverables:
  - "Un chart Helm charts/relay (Deployment, Service, Ingress, HPA, PDB, ServiceAccount, NetworkPolicy, ConfigMap) avec values.schema.json"
  - "PostgreSQL en StatefulSet avec PVC, Secret et Service headless (manifestes ou chart dédié)"
  - "Ingress en TLS avec cert-manager (autorité de certification locale ou Let's Encrypt staging)"
  - "NetworkPolicies : refus par défaut, puis flux ingress → relay → postgres seulement"
  - "RBAC : un ServiceAccount par application, un rôle lecture seule pour un utilisateur « dev » limité au namespace"
  - "Un Makefile qui crée le cluster et installe tout, une CI qui valide le chart, et un README avec démonstration"
acceptance:
  - "make cluster && make deploy produit un relay joignable en https://relay.localtest.me (ou équivalent) avec un certificat émis par cert-manager"
  - "Les notes persistent après suppression du pod PostgreSQL (kubectl delete pod postgres-0)"
  - "Sous charge (hey, k6 ou ab), le HPA fait passer relay d'au moins 2 à au moins 4 réplicas, puis redescend"
  - "Un pod de test sans label autorisé ne peut pas joindre PostgreSQL sur 5432, alors que relay le peut"
  - "kubectl auth can-i delete pods --as=dev -n relay renvoie no ; kubectl auth can-i get pods --as=dev -n relay renvoie yes"
  - "Les conteneurs tournent en non root avec readOnlyRootFilesystem, requests et limits définies, probes liveness et readiness distinctes"
  - "helm lint, kubeconform et les tests helm unittest passent en CI"
  - "Un rolling update vers une nouvelle version ne provoque aucune erreur sur une boucle de requêtes continue"
stretch:
  - "Remplacer le StatefulSet maison par l'opérateur CloudNativePG avec sauvegardes"
  - "Utiliser la Gateway API à la place de l'Ingress"
  - "Ajouter Pod Security Admission en mode restricted sur le namespace"
  - "Publier le chart dans un registre OCI (GHCR) depuis la CI"
---

## Contexte

`relay` a du succès et l'entreprise migre ses services vers Kubernetes. L'équipe plateforme te confie le premier déploiement « modèle », qui servira d'exemple aux autres équipes. Il ne suffit pas que ça tourne : il faut que ce soit **sécurisé**, **résilient** et **reproductible**, avec un chart Helm que d'autres pourront réutiliser. Tout se fait gratuitement sur ta machine avec kind ou sur une petite VM k3s.

## Ce que tu vas construire

```text
                  https://relay.localtest.me
                              │
                  ┌───────────▼────────────┐
                  │ Ingress (TLS, cert-manager)
                  └───────────┬────────────┘
namespace relay               │
  ┌───────────────────────────▼──────────────────────────┐
  │  Service relay ──▶ Deployment relay (2..6 pods)      │
  │                     ▲ HPA (CPU)   PDB minAvailable 1 │
  │                     │ ServiceAccount relay (aucun droit API)
  │                     │                                │
  │      NetworkPolicy : default-deny + règles explicites│
  │                     ▼                                │
  │  Service headless ─▶ StatefulSet postgres (1 pod)    │
  │                       └─ PVC 1Gi                     │
  └──────────────────────────────────────────────────────┘
  RBAC : Role "lecture" ─ RoleBinding ─ utilisateur dev
```

## Étapes guidées

1. **Cluster et premier déploiement.** Avec [/parcours/kubernetes/06-lab-deployer-relay/](/parcours/kubernetes/06-lab-deployer-relay/), crée un cluster (kind avec un CNI qui applique les NetworkPolicies, comme Calico, ou k3s) et déploie relay avec des manifestes bruts : Deployment, Service, probes, requests et limits.
2. **PostgreSQL en StatefulSet.** Avec [/parcours/kubernetes/13-lab-postgres-statefulset/](/parcours/kubernetes/13-lab-postgres-statefulset/) : Service headless, `volumeClaimTemplates`, Secret pour le mot de passe, readiness `pg_isready`. Branche relay via `DATABASE_URL` et vérifie `/readyz`.
3. **Ingress et TLS.** Avec [/parcours/kubernetes/09-lab-ingress/](/parcours/kubernetes/09-lab-ingress/), installe un contrôleur Ingress et cert-manager. Crée un `ClusterIssuer` (CA auto-signée en local) et un certificat pour ton hôte.
4. **Passer à Helm.** Avec [/parcours/kubernetes/19-lab-helm-kustomize/](/parcours/kubernetes/19-lab-helm-kustomize/), transforme tes manifestes en chart `charts/relay` : valeurs par défaut raisonnables, `values.schema.json`, helpers de labels, notes d'installation. Ajoute des tests `helm unittest`.
5. **Autoscaling et disponibilité.** Installe metrics-server, ajoute un HPA (min 2, max 6) et un PodDisruptionBudget. Génère de la charge et observe avec `kubectl get hpa -w`.
6. **Sécurité.** `securityContext` (non root, `readOnlyRootFilesystem`, `allowPrivilegeEscalation: false`, capabilities retirées), `automountServiceAccountToken: false`, NetworkPolicies en refus par défaut puis ouvertures explicites (y compris le DNS), RBAC lecture seule pour `dev`. Teste chaque règle avec un pod temporaire et `kubectl auth can-i`.
7. **CI et Makefile.** CI : `helm lint`, `helm template | kubeconform`, `helm unittest`, et un job qui crée un cluster kind et installe le chart. Makefile : `cluster`, `deploy`, `test`, `load`, `destroy`.
8. **Exercice de résilience.** Supprime des pods relay, le pod PostgreSQL, fais un rolling update sous une boucle de requêtes : documente ce que tu observes.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Chart | Paramétrable, schéma de valeurs, tests, lint propre |
| Fiabilité | Probes correctes, PDB, HPA fonctionnel, rolling update sans erreur |
| Données | StatefulSet avec stockage persistant, survie à la perte du pod |
| Sécurité | Non root, FS en lecture seule, NetworkPolicies testées, RBAC minimal |
| Reproductibilité | Cluster et déploiement complets en deux commandes |
| Documentation | Schéma, choix justifiés, scénarios de panne décrits |

## Présenter ton projet

- **README** : schéma, tableau des valeurs principales du chart, résultats des tests de résilience (ce que tu as cassé, ce qui s'est passé).
- **Démo** : un GIF en écran partagé : `kubectl get hpa,pods -w` d'un côté, le générateur de charge de l'autre ; puis la NetworkPolicy qui bloque un pod non autorisé.
- **En entretien** : explique le chemin d'une requête de l'Ingress jusqu'à PostgreSQL, la différence entre liveness et readiness, pourquoi un StatefulSet pour la base, et ce que tu changerais pour la production (base managée ou opérateur, sauvegardes, multi-zones).

## Pour aller plus loin

- Opérateur CloudNativePG avec sauvegardes vers un stockage objet.
- Gateway API à la place de l'Ingress.
- Pod Security Admission en mode `restricted` et publication du chart en OCI sur GHCR.
