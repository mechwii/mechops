---
title: "Lab — Signer relay sans clé avec Cosign et attester son SBOM"
description: "Dans GitHub Actions, construire et pousser l'image relay sur GHCR, générer son SBOM avec Syft, la signer en keyless avec Cosign via OIDC, y attacher l'attestation SBOM, puis tout vérifier en local."
track: devsecops
order: 9
kind: lab
level: avance
duration: 90
objectives:
  - "Pousser une image sur GHCR depuis GitHub Actions et récupérer son digest"
  - "Générer un SBOM SPDX de l'image avec Syft"
  - "Signer l'image en keyless avec Cosign grâce au jeton OIDC du workflow"
  - "Attacher et vérifier une attestation SBOM"
  - "Prouver qu'une vérification échoue avec une mauvaise identité ou une image non signée"
prerequisites:
  - devsecops/08-supply-chain
  - devsecops/07-lab-pipeline-securite
environment:
  name: "GitHub Actions + GitHub Container Registry, et Cosign sur ton poste"
  url: "https://docs.sigstore.dev/cosign/system_config/installation/"
  note: "Gratuit avec un dépôt public. Les signatures keyless sont enregistrées dans le journal public Rekor : elles révèlent le nom du dépôt et du workflow, ce qui convient à un dépôt public."
tasks:
  - title: "Écrire le workflow release : build, push et récupération du digest"
  - title: "Générer le SBOM SPDX avec Syft dans le workflow"
  - title: "Signer l'image en keyless et attacher l'attestation SBOM"
  - title: "Rendre l'image publique et installer Cosign en local"
  - title: "Vérifier signature et attestation avec l'identité exacte du workflow"
  - title: "Constater l'échec avec une mauvaise identité et avec une image non signée"
quiz:
  - q: "Pourquoi le job a-t-il besoin de la permission id-token: write ?"
    options: ["Pour écrire dans le dépôt", "Pour obtenir un jeton OIDC signé par GitHub, que Fulcio échange contre un certificat de signature", "Pour pousser l'image", "Pour créer une release"]
    answer: 1
    explain: "Sans jeton OIDC, pas d'identité à certifier : la signature keyless est impossible. packages: write, lui, sert à pousser dans GHCR."
  - q: "Pourquoi signer l'image par son digest plutôt que par une étiquette ?"
    options: ["Le digest est plus court", "Le digest désigne un contenu immuable ; une étiquette peut être déplacée vers une autre image après la signature", "Cosign refuse les étiquettes", "Les étiquettes ne sont pas supportées par GHCR"]
    answer: 1
    explain: "Signer une étiquette revient à signer une adresse dont le contenu peut changer. Le digest est l'empreinte du manifeste lui-même."
  - q: "La commande cosign verify réussit avec --certificate-identity-regexp '.*'. Qu'en conclure ?"
    options: ["L'image est sûre", "Seulement que quelqu'un, n'importe qui, a signé l'image via Sigstore : sans contrainte sur l'identité, la vérification ne prouve presque rien", "Que Rekor est hors ligne", "Que la signature est expirée"]
    answer: 1
    explain: "N'importe qui peut obtenir un certificat Fulcio pour sa propre identité et signer une image publique. C'est l'identité attendue qui fait la valeur de la vérification."
sources:
  - title: "Cosign"
    url: "https://www.stephane-robert.info/docs/securiser/supply-chain/cosign/"
    author: "Stéphane Robert"
  - title: "Sigstore — Signing containers"
    url: "https://docs.sigstore.dev/cosign/signing/signing_with_containers/"
  - title: "Sigstore — Verifying signatures"
    url: "https://docs.sigstore.dev/cosign/verifying/verify/"
  - title: "anchore/sbom-action"
    url: "https://github.com/anchore/sbom-action"
  - title: "GitHub Docs — Working with the Container registry"
    url: "https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry"
videos:
  - title: "Cosign keyless GitHub Actions (search)"
    url: "https://www.youtube.com/results?search_query=cosign+keyless+signing+github+actions"
    lang: en
  - title: "Signer ses images avec Cosign (recherche)"
    url: "https://www.youtube.com/results?search_query=cosign+sigstore+signer+image+docker"
    lang: fr
---

## Contexte

Le pipeline du lab précédent vérifie que `relay` ne contient pas de vulnérabilités évidentes. Il ne garantit pas que l'image qui sera déployée est **celle qu'il a construite**. Tu ajoutes ici un workflow de publication qui produit, pour chaque image :

```text
 ghcr.io/<pseudo>/relay@sha256:abcd...
   ├── signature  (Cosign keyless, certificat Fulcio pour .github/workflows/release.yml)
   └── attestation SPDX (SBOM Syft, signée de la même façon)
              │
              └── preuves horodatées dans le journal public Rekor
```

Tu travailles dans le dépôt public `relay-secure` du lab précédent.

## Étape 1 — Build, push et digest

Crée `.github/workflows/release.yml` :

```yaml
name: release

on:
  push:
    branches: [main]
    tags: ["v*"]
  workflow_dispatch:

permissions:
  contents: read

jobs:
  build-sign:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write     # pousser dans GHCR
      id-token: write     # obtenir le jeton OIDC pour la signature keyless
    steps:
      - uses: actions/checkout@v4

      - name: Nom d'image en minuscules
        run: echo "IMAGE=ghcr.io/${GITHUB_REPOSITORY_OWNER,,}/relay" >> "$GITHUB_ENV"

      - uses: docker/setup-buildx-action@v3

      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Construire et pousser
        id: build
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: |
            ${{ env.IMAGE }}:${{ github.sha }}
            ${{ env.IMAGE }}:main
          labels: |
            org.opencontainers.image.source=${{ github.server_url }}/${{ github.repository }}
            org.opencontainers.image.revision=${{ github.sha }}

      - name: Afficher la référence par digest
        run: echo "REF=${IMAGE}@${{ steps.build.outputs.digest }}" | tee -a "$GITHUB_ENV"
```

L'étape `build` expose le **digest** du manifeste poussé. Toute la suite travaille sur `REF`, jamais sur une étiquette.

## Étape 2 — Le SBOM

Ajoute à la suite des étapes :

```yaml
      - name: Générer le SBOM (Syft)
        uses: anchore/sbom-action@v0
        with:
          image: ${{ env.REF }}
          format: spdx-json
          output-file: sbom.spdx.json
          upload-artifact: true
```

L'action installe Syft, analyse l'image par son digest et archive le SBOM en artefact du run.

## Étape 3 — Signer et attester

```yaml
      - uses: sigstore/cosign-installer@v3

      - name: Signer l'image (keyless)
        run: cosign sign --yes "$REF"

      - name: Attacher l'attestation SBOM
        run: cosign attest --yes --type spdxjson --predicate sbom.spdx.json "$REF"
```

Pas de clé, pas de secret : Cosign détecte l'environnement GitHub Actions, demande un jeton OIDC (permission `id-token: write`), l'échange contre un certificat Fulcio valable quelques minutes, signe, pousse la signature dans GHCR à côté de l'image et l'enregistre dans Rekor.

Pousse et observe :

```bash
cd ~/code/relay-secure
git add .github/workflows/release.yml
git commit -m "ci: build, sbom, keyless signing"
git push
```

Dans les journaux de l'étape de signature, tu dois voir l'émission du certificat et une ligne mentionnant l'index de l'entrée **tlog** (Rekor). Note le digest affiché par l'étape « Afficher la référence par digest ».

> [!NOTE]
> `docker/build-push-action` ajoute par défaut ses propres attestations de provenance BuildKit, ce qui transforme l'image en index OCI. C'est sans conséquence ici : Cosign signe le digest de l'index, et c'est ce même digest que tu vérifies.

## Étape 4 — Préparer la vérification locale

Rends le paquet public pour pouvoir le tirer sans authentification : sur GitHub, ton profil → *Packages* → `relay` → *Package settings* → *Change visibility* → **Public**.

Installe Cosign :

```bash
# macOS ou Linux avec Homebrew
brew install cosign
# Sinon : binaire de ta plateforme depuis https://github.com/sigstore/cosign/releases
cosign version
```

Définis tes variables (remplace le pseudo et colle le digest noté à l'étape 3) :

```bash
OWNER=<ton-pseudo-en-minuscules>
REPO=<ton-pseudo>/relay-secure
DIGEST=sha256:<le-digest-du-run>
REF="ghcr.io/${OWNER}/relay@${DIGEST}"
# Retrouver le digest à partir de l'étiquette, si besoin :
docker buildx imagetools inspect "ghcr.io/${OWNER}/relay:main" | grep -m1 Digest
```

## Étape 5 — Vérifier signature et attestation

L'identité attendue est l'URL du fichier de workflow à une référence précise :

```bash
IDENTITY="https://github.com/${REPO}/.github/workflows/release.yml@refs/heads/main"
ISSUER="https://token.actions.githubusercontent.com"

cosign verify "$REF" \
  --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer "$ISSUER" | python3 -m json.tool | head -30
```

Sortie attendue : les contrôles réussis (*The cosign claims were validated*, *Existence of the claims in the transparency log was verified offline*, *The code-signing certificate was verified using trusted certificate authority certificates*), puis un JSON où figurent notamment le dépôt, le commit (`githubWorkflowSha`) et le workflow.

Vérifie l'attestation et lis son contenu :

```bash
cosign verify-attestation "$REF" --type spdxjson \
  --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer "$ISSUER" > attestation.json

python3 - <<'EOF'
import json, base64
line = open("attestation.json").readline()
stmt = json.loads(base64.b64decode(json.loads(line)["payload"]))
print("predicateType :", stmt["predicateType"])
print("sujet         :", stmt["subject"][0]["digest"])
print("paquets SBOM  :", len(stmt["predicate"]["packages"]))
EOF
```

Le `predicateType` est celui de SPDX, le sujet est ton digest, et le SBOM contient plusieurs centaines de paquets (OS + Python).

Tu peux aussi exploiter le SBOM vérifié directement :

```bash
python3 -c "
import json,base64
s=json.loads(base64.b64decode(json.loads(open('attestation.json').readline())['payload']))
json.dump(s['predicate'],open('sbom-verifie.spdx.json','w'))"
grype sbom:sbom-verifie.spdx.json 2>/dev/null | head || trivy sbom sbom-verifie.spdx.json | head
```

## Étape 6 — Les cas qui doivent échouer

Une vérification qui ne peut pas échouer ne sert à rien. Teste trois cas :

```bash
# 1. Mauvaise identité (un autre workflow)
cosign verify "$REF" \
  --certificate-identity "https://github.com/${REPO}/.github/workflows/autre.yml@refs/heads/main" \
  --certificate-oidc-issuer "$ISSUER" ; echo "code : $?"      # attendu : non nul

# 2. Mauvais émetteur OIDC
cosign verify "$REF" --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer https://accounts.google.com ; echo "code : $?"   # non nul

# 3. Image non signée : pousse une image de test dans ton propre espace GHCR
echo "FROM busybox" | docker build -t "ghcr.io/${OWNER}/relay:unsigned" -
docker login ghcr.io -u <ton-pseudo>     # mot de passe : un PAT read/write:packages, saisi par toi
docker push "ghcr.io/${OWNER}/relay:unsigned"
cosign verify "ghcr.io/${OWNER}/relay:unsigned" \
  --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" ; echo "code : $?"
# attendu : « no signatures found » et un code non nul
```

> [!TIP]
> Le cas 3 est facultatif si tu ne veux pas créer de jeton d'accès personnel. Si tu le fais, donne au jeton la durée de vie la plus courte possible et supprime-le à la fin du lab.

## Vérification

```bash
cosign verify "$REF" --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" >/dev/null && echo "signature OK"
cosign verify-attestation "$REF" --type spdxjson --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer "$ISSUER" >/dev/null && echo "attestation SBOM OK"
cosign tree "$REF"      # liste la signature et l'attestation attachées à l'image
```

Tu peux aussi retrouver l'entrée publique sur https://search.sigstore.dev en cherchant ton digest.

<details>
<summary>Dépannage : « error obtaining token » ou « no provider found » lors de la signature</summary>

Le job n'a pas la permission `id-token: write`. Elle doit être déclarée au niveau du job (ou du workflow). Sur une pull request venant d'un fork, GitHub ne fournit pas de jeton OIDC : la signature ne doit tourner que sur `main` et les tags.

</details>

<details>
<summary>Dépannage : « denied » ou « unauthorized » en vérification locale</summary>

Le paquet GHCR est encore privé. Rends-le public (étape 4) ou authentifie Docker sur ghcr.io : Cosign réutilise les identifiants de `~/.docker/config.json`.

</details>

<details>
<summary>Dépannage : l'identité ne correspond pas alors que tout semble juste</summary>

Affiche l'identité réellement inscrite dans le certificat :

```bash
cosign verify "$REF" --certificate-identity-regexp '.*' --certificate-oidc-issuer "$ISSUER" \
  | python3 -c "import json,sys; d=json.load(sys.stdin)[0]['optional']; print(d.get('Subject'))"
```

Compare caractère par caractère : casse du pseudo, nom du fichier de workflow, `refs/heads/main` ou `refs/tags/v1.0.0` selon le déclencheur. Utilise ensuite l'identité exacte, jamais `'.*'`.

</details>

<details>
<summary>Solution : accepter les releases taguées en plus de main</summary>

```bash
cosign verify "$REF" \
  --certificate-identity-regexp "^https://github.com/${REPO}/\.github/workflows/release\.yml@refs/(heads/main|tags/v[0-9]+\.[0-9]+\.[0-9]+)$" \
  --certificate-oidc-issuer "$ISSUER"
```

L'expression reste ancrée et restreinte au seul workflow de release.

</details>

## Pour aller plus loin

- Ajoute `actions/attest-build-provenance` au workflow et vérifie avec `gh attestation verify oci://$REF --owner <pseudo>`.
- Génère aussi un SBOM CycloneDX et attache-le avec `--type cyclonedx`.
- Bloque le déploiement d'images non signées dans Kubernetes avec la règle `verifyImages` de Kyverno (leçon suivante).
- Nettoyage : supprime l'étiquette `unsigned` dans *Packages*, et le jeton d'accès personnel si tu en as créé un.
