---
title: "Capstone — Ta plateforme complète"
description: "Le projet final : une plateforme complète pour relay sur un homelab ou une offre cloud gratuite, de l'infrastructure en code au GitOps, avec observabilité, supply chain signée, ADR, runbooks, test de reprise et vidéo de démonstration."
order: 10
level: expert
duration: "4 à 6 semaines"
repo: "relay-platform"
tracks: ["plateforme", "linux", "bash", "git", "dev", "docker", "cicd", "terraform", "cloud", "ansible", "kubernetes", "gitops", "observabilite", "devsecops"]
stack: ["Terraform ou OpenTofu", "Ansible", "k3s", "Argo CD", "Helm", "Kustomize", "cert-manager", "Traefik ou ingress-nginx", "CloudNativePG ou PostgreSQL StatefulSet", "Prometheus", "Grafana", "Loki", "Tempo", "OpenTelemetry", "Cosign", "Kyverno", "SOPS", "Velero ou sauvegardes pg", "GitHub Actions"]
deliverables:
  - "Un dépôt relay-platform (ou une organisation GitHub) qui contient infra/, config/, gitops/, docs/ et le lien vers le dépôt applicatif"
  - "Infrastructure provisionnée en code : 3 VM sur un homelab ou sur l'offre gratuite d'un cloud (ex. instances ARM gratuites), réseau et pare-feu"
  - "Nœuds configurés par Ansible (durcissement, k3s) et cluster bootstrapé en GitOps par Argo CD"
  - "relay déployé en dev et prod avec promotion par PR, TLS, base persistante sauvegardée hors du cluster"
  - "Chaîne CI/CD signée (SBOM, Cosign keyless) et politique d'admission Kyverno"
  - "Observabilité complète avec SLO, alertes burn rate et runbooks"
  - "Au moins 6 ADR, un plan de reprise (RPO/RTO) avec un test de restauration réel documenté, et une vidéo de démonstration de 5 à 8 minutes"
acceptance:
  - "À partir de zéro, la plateforme complète se reconstruit en suivant le README, avec au plus 3 commandes manuelles documentées (hors création des comptes)"
  - "Un commit sur relay se retrouve en dev sans intervention, puis en prod après une PR approuvée, avec une image signée et vérifiée à l'admission"
  - "relay est servi en HTTPS avec un certificat valide et un SLO de disponibilité affiché dans Grafana"
  - "Test de reprise : après destruction du cluster (ou de la base), le service et les données sont restaurés en respectant le RTO et le RPO annoncés, chronométrés dans docs/dr-test.md"
  - "Aucun secret en clair dans les dépôts ; accès SSH uniquement par clé via un point d'entrée unique"
  - "Une alerte budgétaire est active si un cloud est utilisé, et le coût mensuel constaté est documenté"
  - "Les 6 ADR couvrent au minimum : hébergement, distribution Kubernetes, GitOps, stockage des données, gestion des secrets, stratégie d'observabilité"
stretch:
  - "Portail développeur (Backstage) avec un template qui crée un nouveau service sur la plateforme"
  - "Deux clusters (homelab + cloud) gérés par le même Argo CD"
  - "Chaos engineering planifié (pannes de nœud, latence réseau) avec résultats documentés"
  - "Calcul automatique des métriques DORA de la plateforme"
  - "Écrire un article ou donner un talk de meetup sur le projet"
---

## Contexte

Tu es la première personne recrutée dans l'équipe plateforme d'une scale-up genevoise. Les développeurs veulent livrer `relay` (et bientôt d'autres services) sans attendre personne, la direction veut des engagements de fiabilité, et le futur client bancaire exige une chaîne logicielle vérifiable et un plan de reprise testé. Le budget est minimal : un homelab ou une offre cloud gratuite. Ta mission sur six semaines : livrer une **plateforme complète, documentée et démontrée**, qui réunit tout ce que tu as construit dans les projets précédents.

C'est le projet que tu épingles en premier sur ton profil et dont tu parles dans chaque entretien.

## Ce que tu vas construire

```text
                         GitHub
   ┌───────────────┬─────────────────┬─────────────────────┐
   │ relay (code)  │ relay-platform  │ Actions             │
   │               │ infra/ config/  │ CI signée, plan TF, │
   │               │ gitops/ docs/   │ promotion           │
   └──────┬────────┴────────┬────────┴──────────┬──────────┘
          │ image signée    │ état désiré       │ OIDC
          ▼                 ▼                   ▼
     ghcr.io        ┌──────────────────────────────────────┐
                    │  3 VM (homelab ou offre gratuite)    │
   Terraform ─────▶ │  réseau, pare-feu, bastion           │
   Ansible ───────▶ │  durcissement, k3s (1 serveur, 2 agents)
                    │ ┌──────────────────────────────────┐ │
                    │ │ Argo CD (app-of-apps)            │ │
                    │ │  ├─ plateforme : cert-manager,   │ │
                    │ │  │  ingress, Kyverno, monitoring │ │
                    │ │  ├─ relay-dev                    │ │
                    │ │  └─ relay-prod ── PostgreSQL ────┼─┼─▶ sauvegardes
                    │ │  Prometheus · Grafana · Loki ·   │ │   hors site
                    │ │  Tempo · Alertmanager ──▶ alertes│ │   (bucket)
                    │ └──────────────────────────────────┘ │
                    └──────────────────────────────────────┘
```

## Étapes guidées

1. **Cadrage et ADR (semaine 1).** Écris les exigences : SLO visé, RPO/RTO, budget, contraintes. Rédige les premiers ADR (hébergement, distribution Kubernetes). Si tu choisis le cloud, crée l'alerte budgétaire en premier et vérifie précisément les limites de l'offre gratuite. Pour un homelab, appuie-toi sur [/parcours/plateforme/07-lab-homelab-final/](/parcours/plateforme/07-lab-homelab-final/).
2. **Infrastructure en code.** Réutilise tes modules du projet 4 ([/parcours/terraform/09-lab-module/](/parcours/terraform/09-lab-module/), [/parcours/cloud/06-lab-vm-bucket-terraform/](/parcours/cloud/06-lab-vm-bucket-terraform/)) : réseau, 3 VM, bucket de sauvegarde, état distant. CI avec plan en PR comme dans [/parcours/terraform/13-lab-terraform-ci/](/parcours/terraform/13-lab-terraform-ci/).
3. **Configuration des nœuds.** Reprends tes rôles du projet 5 ([/parcours/ansible/10-lab-role-durcissement/](/parcours/ansible/10-lab-role-durcissement/)), accès par bastion ([/parcours/linux/16-lab-ssh-bastion/](/parcours/linux/16-lab-ssh-bastion/)), puis installe k3s par un rôle testé avec Molecule ([/parcours/ansible/12-tests-molecule/](/parcours/ansible/12-tests-molecule/)).
4. **Bootstrap GitOps.** Installe Argo CD et une Application racine ([/parcours/gitops/03-lab-argocd/](/parcours/gitops/03-lab-argocd/)). Toute la plateforme (ingress, cert-manager, Kyverno, monitoring) arrive par Git. Secrets via SOPS ([/parcours/gitops/06-secrets-gitops/](/parcours/gitops/06-secrets-gitops/)).
5. **relay en dev et prod.** Chart Helm du projet 6 ([/parcours/kubernetes/19-lab-helm-kustomize/](/parcours/kubernetes/19-lab-helm-kustomize/)), TLS ([/parcours/kubernetes/09-lab-ingress/](/parcours/kubernetes/09-lab-ingress/)), base persistante ([/parcours/kubernetes/13-lab-postgres-statefulset/](/parcours/kubernetes/13-lab-postgres-statefulset/)), promotion par PR ([/parcours/gitops/07-lab-promotion/](/parcours/gitops/07-lab-promotion/)).
6. **Chaîne logicielle.** Pipeline du projet 3 ([/parcours/cicd/06-lab-build-push-ghcr/](/parcours/cicd/06-lab-build-push-ghcr/), [/parcours/cicd/11-lab-release-auto/](/parcours/cicd/11-lab-release-auto/)) enrichi par le projet 9 : scans ([/parcours/devsecops/07-lab-pipeline-securite/](/parcours/devsecops/07-lab-pipeline-securite/)), signature ([/parcours/devsecops/09-lab-cosign/](/parcours/devsecops/09-lab-cosign/)), admission ([/parcours/devsecops/10-policy-as-code/](/parcours/devsecops/10-policy-as-code/)).
7. **Observabilité et SLO.** Stack du projet 8 ([/parcours/observabilite/12-lab-kube-prometheus/](/parcours/observabilite/12-lab-kube-prometheus/), [/parcours/observabilite/09-lab-otel-relay/](/parcours/observabilite/09-lab-otel-relay/)), SLO et burn rate ([/parcours/observabilite/10-slo-error-budgets/](/parcours/observabilite/10-slo-error-budgets/)), runbooks pour chaque alerte. Dimensionne la rétention selon les ressources disponibles.
8. **Sauvegarde et reprise.** Sauvegardes de la base vers le bucket hors cluster, sauvegarde de la clé SOPS hors ligne. Puis le vrai test : **détruis** le cluster (ou la base), reconstruis à partir de Git et des sauvegardes, chronomètre et compare à ton RTO/RPO. Documente tout ce qui a coincé dans `docs/dr-test.md`.
9. **Documentation et démonstration.** README d'accueil, schéma, ADR, runbooks, postmortem du test de reprise, coût réel. Enregistre la vidéo.

> [!TIP]
> Ne cherche pas à tout faire parfaitement dès la première semaine. Livre une tranche verticale fine (une VM, k3s, Argo CD, relay en HTTP) puis enrichis couche par couche. Un capstone incomplet mais qui fonctionne de bout en bout vaut mieux qu'une moitié de plateforme très soignée.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Reproductibilité | Reconstruction depuis zéro en suivant le README |
| Automatisation | Du commit à la production sans action manuelle hors approbation |
| Sécurité | Durcissement, secrets chiffrés, images signées et vérifiées, moindre privilège |
| Fiabilité | SLO mesuré, alertes utiles, runbooks, test de reprise réussi et chronométré |
| Architecture | ADR argumentés avec options écartées et conséquences |
| Coût | Nul ou maîtrisé, documenté, alerte budgétaire active |
| Communication | README, vidéo et schémas compréhensibles par un recruteur non spécialiste et approfondis pour un tech lead |

## Présenter ton projet

- **README d'accueil** : une phrase de pitch, le schéma, un tableau « capacité / outil / ADR », les liens vers la vidéo, les runbooks, le test de reprise et les autres dépôts. Les résultats chiffrés en haut : temps de reconstruction, RTO/RPO mesurés, lead time du commit à la prod, coût mensuel.
- **Vidéo (5 à 8 minutes)** : 1) le problème et l'architecture ; 2) un commit qui part en dev puis en prod ; 3) une image non signée refusée ; 4) une injection d'erreurs qui déclenche une alerte et le runbook ; 5) l'extrait du test de reprise ; 6) ce que tu ferais ensuite.
- **En entretien** : prépare un récit de dix minutes et une version de deux minutes. Insiste sur les **compromis** (pourquoi k3s, pourquoi pas une base managée, ce qui casserait à dix fois la charge), sur ce qui a échoué pendant le test de reprise et ce que tu as changé. C'est ce passage qui distingue un ingénieur d'un suiveur de tutoriels.
- **Partage** : un post LinkedIn avec le schéma et la vidéo, et pourquoi pas un talk de meetup.

## Pour aller plus loin

- Un portail développeur (Backstage) avec un template « nouveau service » qui crée dépôt, pipeline et Application Argo CD.
- Un second cluster piloté par le même Argo CD, et une bascule entre les deux.
- Des expériences de chaos planifiées et les métriques DORA de la plateforme publiées dans Grafana.
