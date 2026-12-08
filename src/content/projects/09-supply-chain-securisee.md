---
title: "Chaîne d'approvisionnement logicielle sécurisée"
description: "Un pipeline DevSecOps pour relay : détection de secrets, SAST, scan de dépendances et d'image, SBOM, signature Cosign keyless et attestations, puis vérification à l'admission par Kyverno."
order: 9
level: avance
duration: "2 à 3 semaines"
repo: "relay-supply-chain"
tracks: ["devsecops"]
stack: ["GitHub Actions", "gitleaks", "Semgrep", "Trivy", "Syft", "Cosign (Sigstore)", "Kyverno", "Dependabot ou Renovate", "OpenSSF Scorecard", "Kubernetes (kind)"]
deliverables:
  - "Hooks pre-commit (gitleaks, Semgrep ou linters) et leur équivalent obligatoire en CI"
  - "Un workflow sécurité : gitleaks, Semgrep, scan des dépendances et de l'image avec Trivy, résultats SARIF dans l'onglet Security de GitHub"
  - "Une SBOM (SPDX ou CycloneDX) générée pour chaque image et attachée en attestation"
  - "Une signature Cosign keyless (OIDC GitHub) de chaque image publiée, référencée par digest"
  - "Des politiques Kyverno : verifyImages (signature émise par ton workflow), interdiction des tags latest, conteneurs non root"
  - "Un modèle de menaces simple (docs/threat-model.md) et un README avec démonstration"
acceptance:
  - "Un commit contenant une fausse clé d'API au format reconnu est bloqué en local par le hook et en CI par gitleaks"
  - "Une vulnérabilité de code introduite volontairement (ex. injection SQL) est signalée par Semgrep et fait échouer la PR"
  - "cosign verify avec --certificate-identity (ton workflow) et --certificate-oidc-issuer https://token.actions.githubusercontent.com réussit sur l'image publiée"
  - "cosign verify-attestation retrouve la SBOM de l'image"
  - "Kyverno refuse dans le cluster une image non signée ou signée par une autre identité, et accepte l'image du pipeline"
  - "Kyverno refuse un pod qui utilise un tag latest ou qui tourne en root"
  - "Le workflow n'utilise aucune clé de signature stockée : permissions id-token: write et packages: write uniquement là où c'est nécessaire"
stretch:
  - "Générer une provenance SLSA avec les générateurs officiels et la vérifier"
  - "Atteindre un bon score OpenSSF Scorecard et afficher le badge"
  - "Scanner les manifestes Kubernetes et le Terraform (Trivy config, Checkov) dans la même chaîne"
  - "Politique Kyverno qui exige une SBOM attestée sans vulnérabilité critique"
---

## Contexte

Un client du secteur bancaire suisse audite les fournisseurs de logiciels et pose trois questions à ton entreprise : comment prouvez-vous que l'image qui tourne chez nous est bien celle que vous avez construite ? Que contient-elle exactement ? Comment empêchez-vous une image modifiée d'être déployée ? Aujourd'hui, personne ne sait répondre. Tu construis la chaîne qui permet d'y répondre avec des preuves vérifiables, en t'appuyant uniquement sur des outils libres.

## Ce que tu vas construire

```text
 poste dev                CI (GitHub Actions)                         cluster
 ─────────                ───────────────────                         ───────
 pre-commit      PR ─▶ gitleaks ─ Semgrep ─ Trivy fs ─┐
 (gitleaks,                                           ├─ SARIF ─▶ onglet Security
  Semgrep)       main ─▶ build ─ Trivy image ─────────┘
                           │
                           ├─ push ghcr.io/…/relay@sha256:…
                           ├─ Syft ─▶ SBOM ─▶ cosign attest
                           └─ cosign sign (keyless, OIDC)
                                    │
                         Sigstore (Fulcio + Rekor)
                                    │
                                    ▼
                          Kyverno verifyImages ─▶ admis / refusé
```

## Étapes guidées

1. **Modèle de menaces.** Liste les étapes de ta chaîne (poste, dépôt, CI, registre, cluster) et pour chacune ce qui pourrait mal tourner : secret fuité, dépendance malveillante, action compromise, image remplacée dans le registre. Ce document guide tout le reste.
2. **Shift left.** Installe pre-commit avec gitleaks et Semgrep, comme dans [/parcours/git/10-hooks-precommit-signature/](/parcours/git/10-hooks-precommit-signature/). Signe tes commits.
3. **Pipeline de sécurité.** Avec [/parcours/devsecops/07-lab-pipeline-securite/](/parcours/devsecops/07-lab-pipeline-securite/), crée le workflow : gitleaks sur tout l'historique, Semgrep avec des règles Python et OWASP, `trivy fs` pour les dépendances, `trivy image` après le build. Exporte en SARIF. Active Dependabot ou Renovate. Reprends les durcissements de [/parcours/cicd/12-securiser-ci/](/parcours/cicd/12-securiser-ci/).
4. **SBOM.** Génère une SBOM avec Syft (ou Trivy) pour chaque image, publie-la comme artefact et comme attestation.
5. **Signature keyless.** Avec [/parcours/devsecops/09-lab-cosign/](/parcours/devsecops/09-lab-cosign/), signe l'image **par digest** avec Cosign en mode keyless (identité OIDC du workflow), puis `cosign attest` la SBOM. Vérifie localement avec `cosign verify` en précisant l'identité et l'émetteur attendus.
6. **Politique d'admission.** Avec [/parcours/devsecops/10-policy-as-code/](/parcours/devsecops/10-policy-as-code/), installe Kyverno dans kind et écris une `ClusterPolicy` `verifyImages` qui exige ta signature (sujet = ton workflow sur `main`), plus des règles contre `latest` et l'exécution en root. Commence en mode `Audit`, puis passe en `Enforce`.
7. **Démontrer les refus.** Pousse une image construite à la main (non signée) et tente de la déployer ; signe une image avec une autre identité ; déploie un pod en root. Garde les messages de refus pour le README.

> [!CAUTION]
> Pour les tests de détection de secrets, utilise uniquement des valeurs factices fabriquées pour l'occasion ou les exemples fournis par la documentation des outils. Ne commite jamais une vraie clé, même pour la supprimer ensuite.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Couverture | Secrets, code, dépendances, image, configuration contrôlés |
| Intégrité | Images signées par digest, identité vérifiée, aucune clé longue durée |
| Transparence | SBOM générée et attestée pour chaque version |
| Application | Le cluster refuse réellement ce qui n'est pas conforme |
| Pragmatisme | Seuils de blocage justifiés, exceptions documentées et datées |
| Documentation | Modèle de menaces, procédure de vérification pour un client |

## Présenter ton projet

- **README** : schéma, tableau « menace / contrôle / outil / bloquant ou non », la commande `cosign verify` complète qu'un client pourrait lancer lui-même, et les captures des refus Kyverno.
- **Démo** : une vidéo : PR avec une fausse clé bloquée, fusion, signature visible dans les logs, déploiement accepté, puis image non signée refusée par le cluster.
- **En entretien** : explique ce qu'apporte le keyless par rapport à une clé de signature, ce que contient une SBOM et à quoi elle sert lors d'une nouvelle CVE, pourquoi signer un digest et pas un tag, et comment tu évites de bloquer l'équipe avec des faux positifs.

## Pour aller plus loin

- Provenance SLSA générée et vérifiée.
- Badge OpenSSF Scorecard et plan d'amélioration.
- Politique exigeant une attestation de scan sans vulnérabilité critique.
