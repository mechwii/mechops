---
title: "Lab — Un pipeline de sécurité GitHub Actions pour relay"
description: "Construire pour relay un workflow GitHub Actions qui enchaîne gitleaks, Semgrep, Trivy (fs, image, config), l'envoi des résultats SARIF dans le code scanning et un scan ZAP baseline du conteneur, avec des seuils de blocage clairs."
track: devsecops
order: 7
kind: lab
level: avance
duration: 120
objectives:
  - "Assembler un workflow de sécurité multi-jobs dans GitHub Actions"
  - "Publier les résultats Semgrep et Trivy au format SARIF dans le code scanning"
  - "Scanner l'image construite et lancer un ZAP baseline sur le conteneur en cours d'exécution"
  - "Définir des seuils de blocage et les éprouver avec une pull request volontairement vulnérable"
prerequisites:
  - devsecops/06-sast-sca-dast
  - devsecops/05-lab-secret-commite
environment:
  name: "GitHub (dépôt public) et GitHub Actions"
  url: "https://docs.github.com/fr/actions"
  note: "Gratuit pour un dépôt public : minutes Actions et code scanning inclus. Sur un dépôt privé personnel, le code scanning n'est pas disponible : les rapports restent en artefacts."
tasks:
  - title: "Préparer un dépôt public relay-secure avec relay, un Dockerfile et une règle Semgrep"
  - title: "Écrire le job secrets (gitleaks) et le job SAST (Semgrep + SARIF)"
  - title: "Ajouter les jobs Trivy fs et Trivy config avec publication SARIF"
  - title: "Ajouter le job image : build, scan Trivy, démarrage du conteneur et ZAP baseline"
  - title: "Vérifier l'onglet Security et protéger la branche main"
  - title: "Ouvrir une pull request vulnérable et constater le blocage"
quiz:
  - q: "Pourquoi l'étape d'upload SARIF porte-t-elle la condition if: always() ?"
    options: ["Pour l'exécuter deux fois", "Pour publier les résultats même quand l'étape de scan précédente a échoué à cause d'un seuil", "Pour accélérer le job", "C'est obligatoire pour toutes les étapes"]
    answer: 1
    explain: "Sans elle, un scan qui bloque arrête le job avant la publication, et tu perds justement les résultats qui expliquent le blocage."
  - q: "Que fait l'option ignore-unfixed de Trivy dans le seuil de blocage ?"
    options: ["Elle ignore toutes les CVE", "Elle n'échoue pas sur les vulnérabilités sans version corrigée disponible, sur lesquelles l'équipe ne peut pas agir immédiatement", "Elle corrige automatiquement les paquets", "Elle masque les résultats dans le SARIF"]
    answer: 1
    explain: "Bloquer sur une CVE sans correctif ne mène à aucune action possible. On la suit dans le rapport, mais on ne bloque que sur ce qui est corrigeable."
  - q: "Quelle permission le job doit-il avoir pour envoyer un SARIF au code scanning ?"
    options: ["contents: write", "security-events: write", "packages: write", "id-token: write"]
    answer: 1
    explain: "security-events: write autorise l'envoi des alertes. On l'accorde uniquement aux jobs qui en ont besoin, le reste du workflow restant en lecture seule."
sources:
  - title: "Trivy"
    url: "https://www.stephane-robert.info/docs/securiser/analyser-code/trivy/"
    author: "Stéphane Robert"
  - title: "GitHub Docs — Uploading a SARIF file to GitHub"
    url: "https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/uploading-a-sarif-file-to-github"
  - title: "Semgrep — Sample CI configurations"
    url: "https://semgrep.dev/docs/semgrep-ci/sample-ci-configs"
  - title: "aquasecurity/trivy-action"
    url: "https://github.com/aquasecurity/trivy-action"
  - title: "ZAP — Baseline scan"
    url: "https://www.zaproxy.org/docs/docker/baseline-scan/"
videos:
  - title: "DevSecOps pipeline GitHub Actions (recherche)"
    url: "https://www.youtube.com/results?search_query=devsecops+pipeline+github+actions+trivy+semgrep"
    lang: en
  - title: "Pipeline DevSecOps (recherche)"
    url: "https://www.youtube.com/results?search_query=pipeline+devsecops+github+actions+fran%C3%A7ais"
    lang: fr
---

## Contexte

Tu connais les familles d'analyse. Tu vas maintenant les assembler dans un workflow qui tourne à chaque push et pull request sur `relay` :

```text
             ┌── secrets ──── gitleaks (historique complet)
             ├── sast ─────── Semgrep ──▶ SARIF ──▶ Security > Code scanning
 push / PR ──┼── deps ─────── Trivy fs ──▶ SARIF
             ├── iac ──────── Trivy config ──▶ SARIF
             └── image ────── docker build ─▶ Trivy image ─▶ docker run ─▶ ZAP baseline ─▶ artefact
```

Seuils de blocage choisis :

| Job | Bloque si |
|---|---|
| secrets | Un secret est détecté |
| sast | Une règle de sévérité ERROR est déclenchée |
| deps, image | Une vulnérabilité HIGH ou CRITICAL **avec correctif disponible** |
| iac | Une mauvaise configuration HIGH ou CRITICAL |
| dast | Une alerte ZAP de niveau FAIL (les WARN sont rapportées sans bloquer) |

> [!IMPORTANT]
> Le code scanning (onglet *Security*) est gratuit sur les dépôts **publics**. C'est pourquoi ce lab utilise un dépôt public, qui ne contient rien de sensible. Ne scanne avec ZAP que ton propre conteneur, démarré dans le job.

## Étape 1 — Préparer le dépôt

Crée sur GitHub un dépôt **public** vide `relay-secure`, puis :

```bash
git clone --depth 1 https://github.com/mechwii/mechops.git /tmp/mechops 2>/dev/null || true
mkdir -p ~/code/relay-secure && cd ~/code/relay-secure
git init -b main
cp -r /tmp/mechops/workspace/relay/. .
git remote add origin git@github.com:<ton-pseudo>/relay-secure.git
```

Si le dossier ne contient pas de Dockerfile, ajoute celui-ci (ou ton Dockerfile de la piste Docker) :

```dockerfile
# Dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV PORT=8080
EXPOSE 8080
USER 1000
HEALTHCHECK CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:8080/healthz')"
CMD ["python", "-m", "relay"]
```

Ajoute la règle Semgrep maison vue dans la leçon précédente et une configuration gitleaks :

```bash
mkdir -p .semgrep .github/workflows
cat > .semgrep/relay.yml <<'EOF'
rules:
  - id: relay-sql-fstring
    languages: [python]
    severity: ERROR
    message: "Requête SQL construite par interpolation : utilise des paramètres liés"
    pattern-either:
      - pattern: $CUR.execute(f"...")
      - pattern: $CUR.execute("..." % $X)
      - pattern: $CUR.execute("..." + $X)
EOF
cat > .gitleaks.toml <<'EOF'
[extend]
useDefault = true
EOF
```

Teste en local avant de pousser, c'est beaucoup plus rapide qu'un aller-retour CI :

```bash
docker run --rm -v "$PWD:/src" -w /src semgrep/semgrep semgrep scan --config p/python --config .semgrep/ --error
docker run --rm -v "$PWD:/src" aquasec/trivy:latest fs --severity HIGH,CRITICAL --ignore-unfixed /src
docker run --rm -v "$PWD:/src" aquasec/trivy:latest config /src
```

## Étape 2 — Jobs secrets et SAST

Crée `.github/workflows/security.yml` et commence par l'en-tête et les deux premiers jobs :

```yaml
name: security

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read            # moindre privilège par défaut

concurrency:
  group: security-${{ github.ref }}
  cancel-in-progress: true

jobs:
  secrets:
    name: secrets (gitleaks)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  sast:
    name: sast (semgrep)
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
      - name: Installer Semgrep
        run: python3 -m pip install --quiet semgrep
      - name: Semgrep (rapport complet en SARIF)
        run: >
          semgrep scan --config p/python --config p/flask --config .semgrep/
          --sarif --output semgrep.sarif --metrics off
      - name: Publier le SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: semgrep.sarif
          category: semgrep
      - name: Seuil — échec sur les règles ERROR
        run: >
          semgrep scan --config p/python --config p/flask --config .semgrep/
          --severity ERROR --error --metrics off
```

Le scan tourne deux fois : une fois pour **tout rapporter**, une fois pour **bloquer** uniquement sur ce qui le mérite. Sur un petit projet, c'est l'affaire de quelques secondes.

## Étape 3 — Jobs Trivy fs et config

Ajoute à la suite, dans `jobs:` :

```yaml
  deps:
    name: deps (trivy fs)
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
      - name: Trivy fs (rapport SARIF)
        uses: aquasecurity/trivy-action@0.28.0
        with:
          scan-type: fs
          scan-ref: .
          scanners: vuln,secret
          format: sarif
          output: trivy-fs.sarif
      - name: Publier le SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: trivy-fs.sarif
          category: trivy-fs
      - name: Seuil — HIGH/CRITICAL corrigeables
        uses: aquasecurity/trivy-action@0.28.0
        with:
          scan-type: fs
          scan-ref: .
          scanners: vuln
          severity: HIGH,CRITICAL
          ignore-unfixed: true
          exit-code: "1"
          format: table

  iac:
    name: iac (trivy config)
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
      - name: Trivy config (rapport SARIF)
        uses: aquasecurity/trivy-action@0.28.0
        with:
          scan-type: config
          scan-ref: .
          format: sarif
          output: trivy-config.sarif
      - name: Publier le SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: trivy-config.sarif
          category: trivy-config
      - name: Seuil — mauvaises configurations HIGH/CRITICAL
        uses: aquasecurity/trivy-action@0.28.0
        with:
          scan-type: config
          scan-ref: .
          severity: HIGH,CRITICAL
          exit-code: "1"
          format: table
```

> [!WARNING]
> Une étiquette d'action (`@v4`, `@0.28.0`) peut être déplacée par son propriétaire, ou par un attaquant qui compromet son dépôt. C'est arrivé en 2025 avec une action très populaire. Pour un vrai projet, épingle chaque action tierce par son **SHA de commit complet** (`uses: owner/action@<sha40> # v1.2.3`) et laisse Dependabot proposer les mises à jour.

## Étape 4 — Job image et DAST

```yaml
  image:
    name: image (trivy + zap)
    runs-on: ubuntu-latest
    needs: [secrets]
    permissions:
      contents: read
      security-events: write
    env:
      IMAGE: relay:${{ github.sha }}
    steps:
      - uses: actions/checkout@v4

      - name: Construire l'image
        run: docker build -t "$IMAGE" .

      - name: Trivy image (rapport SARIF)
        uses: aquasecurity/trivy-action@0.28.0
        with:
          scan-type: image
          image-ref: ${{ env.IMAGE }}
          format: sarif
          output: trivy-image.sarif
      - name: Publier le SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: trivy-image.sarif
          category: trivy-image
      - name: Seuil — image HIGH/CRITICAL corrigeables
        uses: aquasecurity/trivy-action@0.28.0
        with:
          scan-type: image
          image-ref: ${{ env.IMAGE }}
          severity: HIGH,CRITICAL
          ignore-unfixed: true
          exit-code: "1"
          format: table

      - name: Démarrer relay
        run: |
          docker run -d --name relay -p 8080:8080 "$IMAGE"
          for i in $(seq 1 30); do
            curl -fsS http://localhost:8080/healthz && exit 0
            sleep 1
          done
          docker logs relay
          exit 1

      - name: ZAP baseline (passif, sur notre propre conteneur)
        run: |
          touch zap-rules.tsv
          docker run --rm --network host -u root -v "$PWD:/zap/wrk:rw" \
            ghcr.io/zaproxy/zaproxy:stable zap-baseline.py \
            -t http://localhost:8080 -c zap-rules.tsv \
            -r zap-report.html -J zap-report.json -I

      - name: Archiver le rapport ZAP
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: zap-report
          path: |
            zap-report.html
            zap-report.json

      - name: Arrêter relay
        if: always()
        run: docker rm -f relay
```

L'option `-I` empêche les alertes WARN de faire échouer l'étape : seules les règles passées en `FAIL` dans `zap-rules.tsv` bloquent. Commence avec un fichier vide, lis le rapport, puis promeut les règles importantes en `FAIL` :

```text
# zap-rules.tsv : identifiant <TAB> action <TAB> (commentaire)
10021	FAIL	(X-Content-Type-Options manquant)
10038	WARN	(Content-Security-Policy manquante)
10036	IGNORE	(Version du serveur exposée : traité au niveau du reverse proxy)
```

> [!TIP]
> Pour générer un fichier de règles listant toutes les alertes possibles, lance une fois `zap-baseline.py -t http://localhost:8080 -g zap-rules.tsv` en local, puis ajuste les actions. Les séparateurs doivent être de vraies tabulations.

Si tu crées `zap-rules.tsv` dans le dépôt, retire la ligne `touch zap-rules.tsv` du workflow.

## Étape 5 — Pousser, lire, protéger

```bash
git add . && git commit -m "ci: security pipeline" && git push -u origin main
```

Dans l'onglet *Actions*, suis l'exécution. Ensuite :

1. Onglet *Security → Code scanning* : les alertes apparaissent par outil (catégories `semgrep`, `trivy-fs`, `trivy-config`, `trivy-image`). Ouvre-en une : fichier, ligne, règle et recommandation.
2. Corrige ou documente ce qui fait échouer le pipeline (souvent une mauvaise configuration du Dockerfile relevée par Trivy config). Itère jusqu'au vert.
3. *Settings → Branches → Add branch ruleset* (ou *branch protection rule*) sur `main` : exige les statuts `secrets (gitleaks)`, `sast (semgrep)`, `deps (trivy fs)`, `iac (trivy config)` et `image (trivy + zap)`, et interdis le push direct.

## Étape 6 — Éprouver avec une pull request vulnérable

```bash
git switch -c test/vulnerable
cat > relay_debug.py <<'EOF'
def find_note(cur, note_id):
    cur.execute(f"SELECT * FROM notes WHERE id = {note_id}")
    return cur.fetchone()
EOF
echo "PyYAML==5.3.1" >> requirements.txt
git add . && git commit -m "test: deliberately vulnerable change"
git push -u origin test/vulnerable
```

Ouvre la pull request. Attendu :

- `sast` échoue sur `relay-sql-fstring`, avec une annotation sur la ligne dans l'onglet *Files changed* ;
- `deps` échoue sur une vulnérabilité critique de PyYAML (exécution de code via `full_load`), corrigée dans une version ultérieure ;
- le bouton de fusion est bloqué par la protection de branche.

Ferme ensuite la pull request **sans la fusionner** et supprime la branche.

## Vérification

```bash
gh run list --workflow security.yml --limit 3          # dernier run sur main : success
gh api repos/<ton-pseudo>/relay-secure/code-scanning/analyses --jq '.[].tool.name' | sort -u
# attendu : Semgrep OSS (ou Semgrep) et Trivy
gh pr list --state closed --limit 1                    # PR de test fermée, non fusionnée
```

Dans *Actions*, le run de la PR de test montre `sast` et `deps` en échec ; le run de `main` est entièrement vert, et l'artefact `zap-report` est téléchargeable.

<details>
<summary>Dépannage : « Resource not accessible by integration » à l'upload SARIF</summary>

Le job n'a pas la permission `security-events: write`, ou le dépôt est privé sans GitHub Advanced Security. Vérifie le bloc `permissions` du job et la visibilité du dépôt. Sur un dépôt privé, remplace l'upload par `actions/upload-artifact` pour conserver les rapports.

</details>

<details>
<summary>Dépannage : relay ne démarre pas dans le job image</summary>

L'étape affiche `docker logs relay` en cas d'échec. Causes fréquentes : `relay` écoute sur `127.0.0.1` au lieu de `0.0.0.0`, une variable obligatoire manque, ou l'utilisateur `1000` n'a pas les droits sur un fichier. Reproduis en local avec `docker run --rm -p 8080:8080 relay:test`.

</details>

<details>
<summary>Dépannage : Trivy config fait échouer le pipeline sur le Dockerfile</summary>

Lis le tableau de l'étape de seuil : chaque constat a un identifiant (par exemple `DS002` pour un conteneur en root). Corrige le Dockerfile (instruction `USER`, `HEALTHCHECK`, pas de `latest`) plutôt que d'ignorer. Pour une exception réelle, crée un `.trivyignore` à la racine, une ligne par identifiant, précédée d'un commentaire daté et justifié.

</details>

<details>
<summary>Solution : ajouter CodeQL en complément de Semgrep</summary>

```yaml
  codeql:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
      - uses: github/codeql-action/init@v3
        with:
          languages: python
          queries: security-extended
      - uses: github/codeql-action/analyze@v3
        with:
          category: codeql
```

CodeQL publie lui-même ses résultats. Compare ses alertes à celles de Semgrep sur la PR de test.

</details>

## Pour aller plus loin

- Ajoute `.github/dependabot.yml` (pip, docker, github-actions) et observe les pull requests de mise à jour.
- Épingle toutes les actions par SHA, puis utilise Dependabot pour les maintenir.
- Ajoute un job `hadolint` sur le Dockerfile et `checkov` sur tes manifests Kubernetes.
- La suite logique est la signature de l'image et la génération d'un SBOM : c'est le lab Cosign de cette piste.
