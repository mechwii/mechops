---
title: "Sécurité de la supply chain logicielle : SBOM, signature, SLSA"
description: "Comprendre les attaques de la chaîne d'approvisionnement (SolarWinds, Codecov, xz) et les parades : SBOM SPDX et CycloneDX avec Syft, signature keyless avec Sigstore et Cosign, provenance et niveaux SLSA, VEX."
track: devsecops
order: 8
kind: lesson
level: avance
duration: 40
objectives:
  - "Analyser les points d'attaque d'une chaîne de livraison à partir d'incidents réels"
  - "Générer et exploiter un SBOM au format SPDX ou CycloneDX"
  - "Expliquer la signature keyless de Sigstore (Fulcio, Rekor, OIDC)"
  - "Situer un pipeline sur l'échelle SLSA et décrire une attestation de provenance"
  - "Expliquer le rôle d'un document VEX dans le tri des vulnérabilités"
prerequisites:
  - devsecops/06-sast-sca-dast
sources:
  - title: "Cosign"
    url: "https://www.stephane-robert.info/docs/securiser/supply-chain/cosign/"
    author: "Stéphane Robert"
  - title: "SLSA — Supply-chain Levels for Software Artifacts"
    url: "https://slsa.dev/"
  - title: "Sigstore — Documentation"
    url: "https://docs.sigstore.dev/"
  - title: "Syft"
    url: "https://github.com/anchore/syft"
  - title: "OWASP CycloneDX"
    url: "https://cyclonedx.org/"
videos:
  - title: "Supply chain security Sigstore (search)"
    url: "https://www.youtube.com/results?search_query=software+supply+chain+security+sigstore+slsa"
    lang: en
  - title: "Sécurité supply chain logicielle (recherche)"
    url: "https://www.youtube.com/results?search_query=s%C3%A9curit%C3%A9+supply+chain+logicielle+sbom"
    lang: fr
quiz:
  - q: "Dans l'attaque SolarWinds, quel maillon a été compromis ?"
    options: ["Le poste d'un client final", "Le système de build de l'éditeur, qui a injecté du code malveillant dans des mises à jour signées et distribuées officiellement", "Un serveur DNS public", "Un mot de passe d'administrateur client"]
    answer: 1
    explain: "Le code source était sain, c'est le build qui a été altéré. Les binaires étaient signés légitimement : la signature seule ne suffit pas, il faut aussi garantir l'intégrité du processus de build."
  - q: "Avec la signature keyless de Sigstore, qu'est-ce qui atteste de l'identité du signataire ?"
    options: ["Une clé privée stockée dans le dépôt", "Un certificat de courte durée émis par Fulcio à partir d'un jeton OIDC (par exemple celui du workflow GitHub Actions), et enregistré dans le journal de transparence Rekor", "Un mot de passe", "L'adresse IP du runner"]
    answer: 1
    explain: "Aucune clé longue durée à protéger : l'identité vient du fournisseur OIDC, le certificat vit quelques minutes, et la preuve horodatée est publique dans Rekor."
  - q: "Quel est l'intérêt d'un document VEX ?"
    options: ["Lister toutes les dépendances", "Déclarer, pour une vulnérabilité donnée, si le produit est réellement affecté ou non, et pourquoi, afin de réduire le bruit des scanners", "Signer une image", "Chiffrer un SBOM"]
    answer: 1
    explain: "Un SBOM liste les composants, un scanner en déduit des CVE potentielles, le VEX précise lesquelles sont exploitables dans ce produit (not_affected, affected, fixed, under_investigation)."
  - q: "Un SBOM généré à partir de l'image finale plutôt que du code source a pour avantage..."
    options: ["D'être plus court", "D'inclure aussi les paquets système et tout ce qui est réellement livré", "D'être signé automatiquement", "De ne contenir aucune CVE"]
    answer: 1
    explain: "Le manifeste du code ignore l'image de base et les paquets OS. Le SBOM de l'artefact livré décrit exactement ce qui tourne en production."
---

## Le problème : tu livres surtout le code des autres

Ton image `relay` contient une distribution Linux, un interpréteur Python, une centaine de paquets PyPI, et elle a été construite par un runner CI avec des actions tierces. Chacun de ces maillons peut être compromis. Les attaquants l'ont compris : plutôt que d'attaquer mille cibles, ils compromettent **un fournisseur** dont mille cibles dépendent.

## Trois attaques qui ont fait école

| Incident | Maillon attaqué | Leçon |
|---|---|---|
| **SolarWinds** (2020) | Le système de build de l'éditeur : du code malveillant injecté au moment de la compilation d'Orion, distribué par mise à jour signée à des milliers de clients | La signature prouve l'origine, pas l'intégrité du build : il faut sécuriser et attester le build lui-même |
| **Codecov** (2021) | Un script d'upload (`bash uploader`) modifié sur le serveur de l'éditeur, exécuté par des milliers de pipelines CI, dont les variables d'environnement (et donc les secrets) ont été exfiltrées | Tout ce qui est téléchargé et exécuté en CI doit être vérifié (empreinte, signature) ; les secrets de CI doivent être limités et courts |
| **xz utils** (2024) | Un mainteneur pseudonyme a gagné la confiance du projet pendant deux ans, puis glissé une porte dérobée dans les archives de publication (absente du dépôt Git), visant sshd | Le dépôt et l'artefact publié peuvent différer ; un projet critique maintenu par une seule personne épuisée est un risque |

S'y ajoutent le **typosquatting** (paquet `reqeusts` au lieu de `requests`), la **confusion de dépendances** (un paquet public portant le nom d'un paquet interne) et les **actions CI compromises** dont l'étiquette de version est déplacée.

```text
 Source ──▶ Dépendances ──▶ Build ──▶ Artefact ──▶ Registre ──▶ Déploiement
 commits    typosquatting    runner    altération  remplacement  image non
 non signés compromission    compromis post-build  d'étiquette   vérifiée
```

## SBOM : savoir ce qu'on livre

Un **SBOM** (*Software Bill of Materials*) est l'inventaire de tous les composants d'un artefact : nom, version, fournisseur, licence, identifiant (purl), empreintes. Quand une vulnérabilité comme Log4Shell tombe, la question « sommes-nous touchés, et où ? » se règle en une requête au lieu de plusieurs jours.

Deux formats standards :

| | SPDX | CycloneDX |
|---|---|---|
| Porté par | Linux Foundation (norme ISO/IEC 5962) | OWASP (norme ECMA-424) |
| Point fort | Licences, conformité juridique | Sécurité : vulnérabilités, VEX, services |
| Formats | JSON, tag-value, YAML, RDF | JSON, XML |

**Syft** génère un SBOM à partir d'une image, d'un dossier ou d'une archive :

```bash
syft relay:1.4.0 -o spdx-json=sbom.spdx.json
syft relay:1.4.0 -o cyclonedx-json=sbom.cdx.json
syft dir:. -o table | head

# Scanner un SBOM plutôt que l'image : rapide et reproductible
grype sbom:sbom.spdx.json
trivy sbom sbom.cdx.json
```

> [!NOTE]
> Le Cyber Resilience Act européen impose progressivement aux fabricants de produits comportant des éléments numériques de documenter leurs composants, notamment sous forme de SBOM. Aux États-Unis, l'Executive Order 14028 l'exige déjà pour les fournisseurs du gouvernement fédéral. Le SBOM devient une pièce attendue de toute livraison.

Génère le SBOM **à partir de l'artefact livré** (l'image), au moment du build, et conserve-le avec l'artefact, idéalement sous forme d'**attestation signée**.

## Signer les artefacts : Sigstore et Cosign

Signer une image garantit que celle que tu déploies est bien celle que ton pipeline a produite, et qu'elle n'a pas été remplacée dans le registre. Historiquement, la signature exigeait de gérer des clés privées longue durée : stockage, rotation, révocation. Peu d'équipes le faisaient.

**Sigstore** (projet de l'OpenSSF) supprime ce fardeau avec la signature **keyless** :

```text
 1. Le job CI obtient un jeton OIDC (identité : dépôt, workflow, branche)
 2. Cosign génère une paire de clés éphémère en mémoire
 3. Fulcio (autorité de certification) vérifie le jeton et émet un certificat valable ~10 min
    qui lie la clé publique à l'identité du workflow
 4. Cosign signe le digest de l'image et pousse la signature dans le registre
 5. Rekor (journal de transparence public, append-only) enregistre la signature horodatée
 6. La clé privée est détruite
```

La vérification contrôle que la signature correspond au digest, que le certificat a été émis par Fulcio pour **l'identité attendue**, et que l'enregistrement existe dans Rekor :

```bash
cosign sign --yes ghcr.io/<pseudo>/relay@sha256:<digest>

cosign verify ghcr.io/<pseudo>/relay@sha256:<digest> \
  --certificate-identity-regexp '^https://github.com/<pseudo>/relay/\.github/workflows/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

> [!IMPORTANT]
> Signe toujours un **digest** (`@sha256:...`), jamais une étiquette (`:latest`, `:1.4.0`) qui peut être déplacée. Et vérifie toujours l'**identité** du signataire : une signature valide par n'importe qui ne prouve rien.

Cosign sait aussi signer avec une clé classique (`cosign generate-key-pair`) ou une clé dans un KMS, pour les environnements isolés d'Internet. Les registres OCI stockent signatures et attestations à côté de l'image.

## Attestations et provenance

Une **attestation** est une affirmation signée à propos d'un artefact, au format **in-toto** : « ce SBOM décrit cette image », « cette image a été construite par ce workflow à partir de ce commit ». La **provenance** est l'attestation qui décrit comment l'artefact a été produit : source, commit, plateforme de build, paramètres.

```bash
cosign attest --yes --type spdxjson --predicate sbom.spdx.json ghcr.io/<pseudo>/relay@sha256:<digest>
cosign verify-attestation --type spdxjson \
  --certificate-identity-regexp '...' --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/<pseudo>/relay@sha256:<digest>
```

GitHub propose aussi `actions/attest-build-provenance`, qui génère une provenance signée via Sigstore, vérifiable avec `gh attestation verify`.

## SLSA : une échelle de maturité

**SLSA** (*Supply-chain Levels for Software Artifacts*, prononcé « salsa ») est un cadre de l'OpenSSF qui définit des niveaux de garanties. La version 1.0 décrit la piste **Build** :

| Niveau | Exigence | Ce que ça protège |
|---|---|---|
| **Build L0** | Rien | — |
| **Build L1** | Une provenance existe, décrivant comment l'artefact a été construit | Les erreurs, et donne de la visibilité |
| **Build L2** | Build sur une plateforme hébergée, provenance **signée** par cette plateforme | L'altération après le build |
| **Build L3** | Plateforme durcie : builds isolés les uns des autres, secrets de signature inaccessibles aux étapes définies par l'utilisateur | L'altération pendant le build, même par un projet malveillant |

Un pipeline GitHub Actions qui produit une provenance signée avec Sigstore atteint L2 ; les générateurs SLSA officiels (*slsa-github-generator*), qui isolent la génération de provenance dans un workflow réutilisable, visent L3. Les versions récentes du cadre ajoutent d'autres pistes (sources, dépendances).

## VEX : réduire le bruit

Un scanner te signale 40 CVE dans l'image de `relay`. Beaucoup concernent du code jamais appelé. Un document **VEX** (*Vulnerability Exploitability eXchange*) permet à l'éditeur d'un produit de déclarer, CVE par CVE, son statut réel :

- `not_affected` (avec une justification, par exemple `vulnerable_code_not_in_execute_path`) ;
- `affected` (avec une action recommandée) ;
- `fixed` ;
- `under_investigation`.

```json
{
  "@context": "https://openvex.dev/ns/v0.2.0",
  "@id": "https://example.com/vex/relay-2026-001",
  "author": "Équipe plateforme",
  "timestamp": "2026-03-04T10:00:00Z",
  "version": 1,
  "statements": [
    {
      "vulnerability": { "name": "CVE-2024-XXXXX" },
      "products": [ { "@id": "pkg:oci/relay?repository_url=ghcr.io/pseudo/relay" } ],
      "status": "not_affected",
      "justification": "vulnerable_code_not_in_execute_path"
    }
  ]
}
```

Trivy et Grype savent consommer un VEX (OpenVEX, CycloneDX VEX, CSAF) pour filtrer leurs résultats : `trivy image --vex relay.vex.json relay:1.4.0`.

## Une chaîne de confiance complète

```text
 commit signé ─▶ dépendances verrouillées et scannées ─▶ build CI hébergé
   ─▶ SBOM (Syft) ─▶ image poussée par digest ─▶ signature + attestations (Cosign keyless)
   ─▶ admission Kubernetes qui vérifie signature et identité (Kyverno verifyImages)
```

Le dernier maillon, la vérification à l'admission, est traité dans la leçon sur le policy as code.

## À retenir

- Les attaques supply chain visent un maillon partagé : build, script de CI, mainteneur, registre.
- Un SBOM (SPDX ou CycloneDX, généré par Syft depuis l'image) dit exactement ce que tu livres.
- La signature keyless Sigstore lie un digest à l'identité OIDC du workflow, sans clé à gérer.
- La provenance décrit comment l'artefact a été construit ; SLSA gradue les garanties du build.
- Le VEX déclare quelles CVE sont réellement exploitables et réduit le bruit des scanners.
