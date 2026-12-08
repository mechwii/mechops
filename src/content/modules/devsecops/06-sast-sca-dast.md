---
title: "SAST, SCA, scan d'IaC et DAST : outiller l'analyse de sécurité"
description: "Les familles d'analyse de sécurité automatisée : SAST avec Semgrep et CodeQL, SCA avec Trivy, Grype et Dependabot, scan d'IaC avec Checkov et Trivy config, DAST avec OWASP ZAP, puis triage et gestion des faux positifs."
track: devsecops
order: 6
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Distinguer SAST, SCA, scan d'IaC, scan d'image et DAST et ce que chacun détecte"
  - "Lancer Semgrep, Trivy et ZAP sur un projet et lire leurs résultats"
  - "Placer chaque analyse au bon moment du pipeline"
  - "Trier les résultats et gérer les faux positifs de façon traçable"
prerequisites:
  - devsecops/01-devsecops-intro
sources:
  - title: "Trivy"
    url: "https://www.stephane-robert.info/docs/securiser/analyser-code/trivy/"
    author: "Stéphane Robert"
  - title: "Semgrep — Documentation"
    url: "https://semgrep.dev/docs/"
  - title: "Trivy — Documentation"
    url: "https://trivy.dev/latest/docs/"
  - title: "OWASP ZAP"
    url: "https://www.zaproxy.org/docs/"
  - title: "OWASP DevSecOps Guideline"
    url: "https://owasp.org/www-project-devsecops-guideline/"
videos:
  - title: "Trivy scan de vulnérabilités (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+trivy"
    channel: "Xavki"
    lang: fr
  - title: "SAST vs DAST vs SCA (search)"
    url: "https://www.youtube.com/results?search_query=SAST+DAST+SCA+explained"
    lang: en
quiz:
  - q: "Une bibliothèque Python que tu utilises a une CVE critique. Quel type d'analyse la détecte ?"
    options: ["SAST", "SCA (analyse de composition logicielle)", "DAST", "Scan d'IaC"]
    answer: 1
    explain: "La SCA inventorie les dépendances (fichiers de verrouillage, image) et les compare aux bases de vulnérabilités connues."
  - q: "Quel est l'avantage propre du DAST par rapport au SAST ?"
    options: ["Il analyse le code source plus vite", "Il teste l'application en fonctionnement et voit ce qui est réellement exposé (en-têtes, configuration, comportement), indépendamment du langage", "Il ne produit jamais de faux positifs", "Il s'exécute avant la compilation"]
    answer: 1
    explain: "Le DAST attaque l'application comme un client externe. Il trouve des problèmes de configuration et d'exécution invisibles dans le code, mais ne sait pas pointer la ligne fautive."
  - q: "Trivy signale une CVE haute dans un paquet système de l'image, sans correctif disponible. Quelle réponse est la plus raisonnable ?"
    options: ["Bloquer toutes les livraisons jusqu'au correctif", "Évaluer l'exploitabilité dans ton contexte, documenter l'acceptation temporaire avec une échéance, et réduire l'image si possible (image distroless ou plus minimale)", "Supprimer Trivy du pipeline", "Ignorer définitivement toutes les CVE de ce paquet"]
    answer: 1
    explain: "On ne peut pas corriger ce qui n'a pas de correctif. On évalue, on trace la décision avec une date de revue, et on réduit la surface. L'option --ignore-unfixed sert à ne pas bloquer sur ces cas."
  - q: "Comment marquer proprement un faux positif Semgrep ?"
    options: ["Supprimer la règle pour tout le monde", "Ajouter un commentaire nosemgrep avec l'identifiant de règle et une justification, relu en pull request", "Désactiver Semgrep sur le fichier", "Renommer la variable"]
    answer: 1
    explain: "L'exception est locale, ciblée, justifiée et visible dans l'historique. Elle se relit en revue de code comme le reste."
---

## Le problème : trop de vulnérabilités, trop tard

Une application moderne, c'est 10 % de code écrit par l'équipe et 90 % de dépendances : bibliothèques, image de base, paquets système, modules Terraform. Les vulnérabilités viennent des deux côtés. Les relire à la main est impossible. Il faut des analyses **automatiques**, chacune spécialisée, placées au bon endroit du pipeline, et une discipline pour **trier** leurs résultats sans s'y noyer.

## La carte des analyses

| Famille | Analyse | Détecte | Outils libres |
|---|---|---|---|
| **SAST** | Code source, sans l'exécuter | Injections, désérialisation dangereuse, crypto faible, secrets | Semgrep, CodeQL, Bandit (Python), gosec |
| **SCA** | Dépendances déclarées et installées | CVE connues, licences | Trivy, Grype, OSV-Scanner, Dependabot, Renovate |
| **Scan d'image** | Couches d'une image de conteneur | CVE des paquets OS et applicatifs, mauvaises pratiques | Trivy, Grype |
| **Scan d'IaC** | Terraform, Kubernetes, Dockerfile, Helm | Mauvaises configurations (bucket public, conteneur root) | Trivy config, Checkov, KICS |
| **Secrets** | Code et historique | Clés, jetons, mots de passe | gitleaks, trufflehog |
| **DAST** | Application en fonctionnement | XSS, en-têtes manquants, cookies non sécurisés, erreurs exposées | OWASP ZAP, Nuclei |

```text
 commit ──▶ PR ─────────────────────────▶ build ──────────▶ déploiement test ──▶ prod
 secrets    SAST, SCA, IaC, secrets         scan d'image       DAST                surveillance
 (hook)     (rapides, à chaque PR)          (avant push)       (baseline)          continue des CVE
```

## SAST : analyser le code

### Semgrep

Semgrep cherche des **motifs** dans l'arbre syntaxique du code. Ses règles ressemblent au code qu'elles cherchent, ce qui les rend lisibles et faciles à écrire. Le moteur et les règles communautaires sont gratuits.

```bash
# Sans installation, via Docker, à la racine du projet
docker run --rm -v "$PWD:/src" semgrep/semgrep semgrep scan --config auto /src
# Avec des jeux de règles explicites
docker run --rm -v "$PWD:/src" semgrep/semgrep semgrep scan \
  --config p/python --config p/flask --config p/secrets --error /src
```

Une règle maison pour `relay`, qui interdit le SQL construit par f-string :

```yaml
# .semgrep/relay.yml
rules:
  - id: relay-sql-fstring
    languages: [python]
    severity: ERROR
    message: "Requête SQL construite par interpolation : utilise des paramètres liés"
    patterns:
      - pattern-either:
          - pattern: $CUR.execute(f"...")
          - pattern: $CUR.execute("..." % $X)
          - pattern: $CUR.execute("..." + $X)
```

```python
cur.execute(f"SELECT * FROM notes WHERE id = {note_id}")   # signalé
cur.execute("SELECT * FROM notes WHERE id = %s", (note_id,))  # correct
```

### CodeQL

CodeQL, développé par GitHub, construit une **base de données** du code et l'interroge avec un langage dédié. Il suit les flux de données (*taint tracking*) d'une source non fiable (paramètre HTTP) vers un point dangereux (requête SQL), même à travers plusieurs fonctions. Plus profond que Semgrep, mais plus lent. Il est gratuit pour les dépôts publics sur GitHub (*code scanning*).

## SCA : analyser les dépendances

La SCA lit les manifestes et fichiers de verrouillage (`requirements.txt`, `poetry.lock`, `package-lock.json`, `go.sum`) et les compare aux bases de vulnérabilités (NVD, GitHub Advisory, OSV).

```bash
# Trivy sur le système de fichiers du projet
trivy fs --scanners vuln,secret,misconfig .
trivy fs --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 .

# Grype, alternative d'Anchore
grype dir:.
```

Pour corriger, il faut aussi **mettre à jour**. **Dependabot** (intégré à GitHub) et **Renovate** ouvrent automatiquement des pull requests de mise à jour :

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: pip
    directory: "/"
    schedule:
      interval: weekly
    groups:
      python-minor:
        update-types: [minor, patch]
  - package-ecosystem: docker
    directory: "/"
    schedule:
      interval: weekly
  - package-ecosystem: github-actions
    directory: "/"
    schedule:
      interval: weekly
```

> [!TIP]
> Les dépendances **transitives** (dépendances de tes dépendances) représentent l'essentiel du risque. Verrouille-les (`pip-compile`, `poetry lock`) pour que le scan voie exactement ce qui est installé.

## Scanner les images

```bash
docker build -t relay:scan .
trivy image relay:scan
trivy image --severity CRITICAL,HIGH --ignore-unfixed relay:scan
trivy image --format table --scanners vuln,secret relay:scan
```

Le premier levier n'est pas de corriger chaque CVE, c'est de **réduire l'image** : une base `python:3.12-slim` contient beaucoup moins de paquets qu'une image complète, et une image distroless ou Chainguard encore moins. Moins de paquets, moins de CVE à trier.

## Scanner l'infrastructure as code

```bash
trivy config .                  # Dockerfile, Kubernetes, Terraform, Helm
trivy config --severity HIGH,CRITICAL k8s/

docker run --rm -v "$PWD:/src" bridgecrew/checkov -d /src --compact
```

Exemples de constats typiques : conteneur qui tourne en root, absence de `readOnlyRootFilesystem`, pas de limites de ressources, image `latest`, groupe de sécurité ouvert sur `0.0.0.0/0`, bucket sans chiffrement.

## DAST : attaquer l'application qui tourne

OWASP ZAP joue le rôle d'un client malveillant. Le **scan baseline** est passif : il explore l'application (*spider*) et analyse les réponses sans envoyer d'attaques, ce qui le rend sûr pour une CI. Le **full scan** lance des attaques actives et se réserve à un environnement de test dédié.

```bash
docker run -d --name relay -p 8080:8080 relay:scan
docker run --rm --network host -v "$PWD:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t http://localhost:8080 -r zap-report.html
```

Le rapport liste des alertes comme l'absence d'en-têtes `Content-Security-Policy` ou `X-Content-Type-Options`, des cookies sans `HttpOnly`, ou des messages d'erreur qui divulguent des détails techniques. Le code de sortie vaut 1 en cas d'alerte FAIL et 2 en cas de WARN, ce qui permet de régler le blocage.

> [!CAUTION]
> Ne lance un scan DAST, même baseline, que sur une application **qui t'appartient** ou pour laquelle tu as une autorisation écrite. Scanner un site tiers peut constituer une infraction (en France, article 323-1 du Code pénal).

## Trier : la partie qui compte vraiment

Un premier scan sur un projet existant produit souvent des centaines de résultats. Sans méthode, l'équipe abandonne. Démarche :

1. **Établir une base** : accepte l'existant comme dette, bloque uniquement les **nouveaux** problèmes (Semgrep `--baseline-commit`, comparaison de SARIF, code scanning de GitHub sur les PR).
2. **Prioriser par risque réel** : sévérité CVSS, mais aussi exploitabilité (score **EPSS**, présence dans le catalogue **CISA KEV**), exposition (le composant est-il joignable ?) et correctif disponible.
3. **Corriger** en priorité ce qui est critique, exploitable et corrigeable.
4. **Documenter les exceptions** de manière ciblée et datée :

```text
# .trivyignore
# CVE-2024-XXXXX : module non utilisé à l'exécution, revue le 2026-06-01, ticket SEC-42
CVE-2024-XXXXX
```

```python
# Requête construite à partir d'une constante interne, aucune entrée utilisateur
cur.execute(f"SELECT count(*) FROM {TABLE_NAME}")  # nosemgrep: relay-sql-fstring
```

5. **Mesurer** : nombre de vulnérabilités critiques ouvertes, délai moyen de correction, taux de faux positifs par règle. Une règle qui produit surtout du bruit doit être réglée ou retirée.

Un format commun facilite tout cela : **SARIF**. Semgrep, Trivy, CodeQL, Checkov et gitleaks savent l'exporter, et GitHub l'affiche dans l'onglet *Security* avec annotations sur les pull requests. C'est ce que tu mettras en place dans le lab pipeline.

> [!IMPORTANT]
> Un outil qui bloque tout finit désactivé. Commence en mode rapport, puis bloque sur des critères nets : secret détecté, CVE critique avec correctif disponible, règle SAST de haute confiance.

## À retenir

- SAST lit ton code, SCA tes dépendances, le scan d'IaC ta configuration, le DAST l'application qui tourne.
- Semgrep pour des règles lisibles et rapides, CodeQL pour l'analyse de flux en profondeur.
- Trivy couvre à lui seul SCA, images, IaC et secrets ; Dependabot ou Renovate assurent les mises à jour.
- ZAP baseline est passif et sûr en CI, uniquement sur tes propres applications.
- Le triage fait la valeur : base de référence, priorisation par exploitabilité, exceptions datées et justifiées.
