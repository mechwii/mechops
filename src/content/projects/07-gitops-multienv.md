---
title: "GitOps multi-environnements avec Argo CD"
description: "Piloter relay sur trois environnements (dev, staging, prod) avec Argo CD en app-of-apps, overlays Kustomize, mise à jour automatique des images et secrets chiffrés avec SOPS."
order: 7
level: avance
duration: "2 à 3 semaines"
repo: "relay-gitops"
tracks: ["gitops"]
stack: ["Argo CD", "Kustomize", "Helm", "Argo CD Image Updater ou Renovate", "SOPS", "age", "KSOPS ou helm-secrets", "kind ou k3s", "GitHub Actions"]
deliverables:
  - "Un dépôt GitOps séparé du code applicatif, avec apps/, envs/dev, envs/staging, envs/prod et bootstrap/"
  - "Une Application racine (app-of-apps) qui crée toutes les autres, y compris les composants de plateforme"
  - "Des overlays Kustomize par environnement (réplicas, ressources, hôte d'Ingress, tag d'image)"
  - "Une mise à jour automatique du tag en dev à chaque nouvelle image, et une promotion vers staging puis prod par pull request"
  - "Des secrets chiffrés avec SOPS et age, déchiffrés dans le cluster, clé privée jamais commitée"
  - "Un AppProject par environnement avec destinations et sources restreintes, et un README avec démonstration"
acceptance:
  - "Après installation d'Argo CD, appliquer uniquement bootstrap/root.yaml suffit à faire apparaître toutes les applications Synced et Healthy"
  - "Une nouvelle image publiée sur GHCR se retrouve déployée en dev sans intervention manuelle, avec un commit traçable dans le dépôt GitOps"
  - "La promotion en prod se fait uniquement par une PR qui modifie envs/prod et nécessite une revue"
  - "Une modification manuelle (kubectl scale) en prod est annulée automatiquement par Argo CD (self-heal)"
  - "Aucun Secret en clair dans le dépôt : git grep sur les valeurs sensibles ne renvoie rien, les fichiers *.enc.yaml sont chiffrés"
  - "Revenir à la version précédente en prod se fait par un git revert, et le cluster suit"
  - "L'AppProject prod refuse une Application qui vise un autre namespace que relay-prod"
stretch:
  - "Utiliser ApplicationSet avec un générateur de liste ou de répertoires pour les environnements"
  - "Notifications Argo CD vers un canal de discussion à chaque synchronisation"
  - "Progressive delivery avec Argo Rollouts (canary) en staging"
  - "Remplacer SOPS par External Secrets Operator branché sur un coffre"
---

## Contexte

L'entreprise a désormais plusieurs clusters et des déploiements faits par `kubectl apply` depuis la CI. Résultat : personne ne sait exactement ce qui tourne en staging, un hotfix appliqué à la main en production a été écrasé deux jours plus tard, et les secrets traînent dans des variables de CI. La décision est prise : **Git devient la source de vérité**. Tu mets en place Argo CD et un modèle de promotion propre entre trois environnements.

## Ce que tu vas construire

```text
 relay (code)                         relay-gitops (état désiré)
 ──────────────                       ──────────────────────────
 push ─▶ CI ─▶ ghcr.io/…/relay:1.4.0  bootstrap/root.yaml  (app-of-apps)
                     │                apps/relay/base/
                     │ image updater  envs/dev/      ◀── commit auto du tag
                     └──────────────▶ envs/staging/  ◀── PR de promotion
                                      envs/prod/     ◀── PR + revue obligatoire
                                      secrets/*.enc.yaml (SOPS + age)
                                              │
                                        Argo CD (pull, réconciliation)
                                 ┌────────────┼────────────┐
                                 ▼            ▼            ▼
                            relay-dev   relay-staging   relay-prod
```

## Étapes guidées

1. **Installer Argo CD.** Avec [/parcours/gitops/03-lab-argocd/](/parcours/gitops/03-lab-argocd/), installe Argo CD sur kind ou k3s, accède à l'interface, crée une première Application qui pointe vers ton chart ou tes manifestes de relay (projet 6).
2. **Structurer le dépôt.** Crée `relay-gitops` séparé du code. Une `base` Kustomize (ou le chart Helm) et trois overlays. Écris un ADR : un dépôt ou deux, répertoires ou branches par environnement.
3. **App-of-apps.** Écris `bootstrap/root.yaml`, une Application qui pointe vers un répertoire contenant les Applications de chaque environnement et des composants de plateforme (ingress, cert-manager). Active `automated` avec `prune` et `selfHeal`.
4. **AppProjects.** Un projet par environnement, avec les dépôts sources autorisés et les namespaces de destination permis. Teste un refus volontaire.
5. **Secrets chiffrés.** Avec [/parcours/gitops/06-secrets-gitops/](/parcours/gitops/06-secrets-gitops/), génère une clé age, configure `.sops.yaml` (chiffrer seulement `data` et `stringData`), installe le déchiffrement côté Argo CD (KSOPS ou plugin), et stocke la clé privée uniquement dans le cluster et dans ton gestionnaire de mots de passe.
6. **Mise à jour automatique et promotion.** Avec [/parcours/gitops/07-lab-promotion/](/parcours/gitops/07-lab-promotion/), configure Argo CD Image Updater (ou Renovate) pour écrire le nouveau tag dans `envs/dev`. Ajoute un workflow GitHub Actions déclenché manuellement qui ouvre une PR copiant le tag de dev vers staging, puis de staging vers prod. Protège `envs/prod` avec CODEOWNERS.
7. **Exercices.** Self-heal (modification manuelle annulée), rollback par `git revert`, suppression accidentelle d'une ressource (prune). Note les temps de réconciliation observés.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Source de vérité | Tout l'état du cluster vient de Git, y compris le bootstrap |
| Promotion | Flux dev → staging → prod par commits et PR traçables |
| Sécurité | Secrets chiffrés, AppProjects restrictifs, revue obligatoire en prod |
| Automatisation | Nouvelle image déployée en dev sans action humaine |
| Résilience | Self-heal et rollback démontrés |
| Documentation | ADR de structure, procédure de bootstrap et de reprise |

## Présenter ton projet

- **README** : schéma, arborescence commentée, tableau « environnement / déclencheur / approbation », capture de l'arbre app-of-apps dans l'interface Argo CD.
- **Démo** : une vidéo courte : publication d'une image, commit automatique en dev, PR de promotion, synchronisation en prod, puis `kubectl scale` manuel annulé par Argo CD.
- **En entretien** : explique le modèle pull contre push, pourquoi séparer dépôt de code et dépôt GitOps, comment tu gères la clé SOPS (et sa perte), et comment tu ferais un hotfix en urgence sans casser le modèle.

## Pour aller plus loin

- ApplicationSet pour générer les environnements.
- Argo Rollouts en canary sur staging, avec analyse de métriques.
- External Secrets Operator à la place de SOPS.
