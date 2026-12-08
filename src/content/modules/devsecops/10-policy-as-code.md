---
title: "Policy as code : OPA, Conftest et Kyverno"
description: "Écrire des règles de sécurité testables et versionnées : bases de Rego avec OPA, Conftest pour contrôler IaC et manifests en CI, Kyverno pour valider, muter, générer et vérifier les images à l'admission, et comparaison avec Gatekeeper."
track: devsecops
order: 10
kind: lesson
level: avance
duration: 45
objectives:
  - "Écrire une règle Rego simple et la tester avec opa"
  - "Contrôler des manifests Kubernetes ou du Terraform en CI avec Conftest"
  - "Écrire des politiques Kyverno de validation, de mutation et de génération"
  - "Exiger des images signées avec la règle verifyImages de Kyverno"
  - "Choisir entre Kyverno et OPA Gatekeeper selon le contexte"
prerequisites:
  - devsecops/08-supply-chain
sources:
  - title: "Parcours Rego"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/rego/parcours/"
    author: "Stéphane Robert"
  - title: "Kyverno"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/securiser/kyverno/"
    author: "Stéphane Robert"
  - title: "Open Policy Agent — Documentation"
    url: "https://www.openpolicyagent.org/docs/latest/"
  - title: "Kyverno — Documentation"
    url: "https://kyverno.io/docs/"
  - title: "Conftest"
    url: "https://www.conftest.dev/"
videos:
  - title: "Kyverno Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kyverno"
    channel: "Xavki"
    lang: fr
  - title: "OPA Rego tutorial (search)"
    url: "https://www.youtube.com/results?search_query=open+policy+agent+rego+tutorial+conftest"
    lang: en
quiz:
  - q: "Quel est l'intérêt de contrôler les manifests avec Conftest en CI si Kyverno les contrôle déjà à l'admission ?"
    options: ["Aucun, c'est redondant", "Donner un retour immédiat au développeur dans sa pull request, avant tout déploiement, tandis que l'admission reste le garde-fou final", "Conftest est plus sûr que Kyverno", "Kyverno ne fonctionne qu'en CI"]
    answer: 1
    explain: "Shift-left : l'erreur est signalée dans la PR, où elle coûte le moins. L'admission protège le cluster contre tout ce qui ne passe pas par la CI."
  - q: "Que fait une politique Kyverno en validationFailureAction Audit ?"
    options: ["Elle bloque les ressources non conformes", "Elle laisse passer les ressources non conformes mais enregistre les violations dans des PolicyReports", "Elle supprime les ressources existantes", "Elle mute les ressources"]
    answer: 1
    explain: "Le mode Audit permet de mesurer l'impact d'une règle sur l'existant avant de passer en Enforce. C'est la démarche recommandée pour tout déploiement de politique."
  - q: "En Rego, que se passe-t-il quand plusieurs règles deny portent le même nom ?"
    options: ["Seule la première est évaluée", "Elles s'additionnent : l'ensemble deny contient les messages de toutes les règles dont le corps est vrai", "C'est une erreur de compilation", "La dernière écrase les autres"]
    answer: 1
    explain: "Les règles partielles d'ensemble se cumulent. Chaque bloc deny ajoute ses messages quand toutes ses conditions sont vraies (ET logique au sein d'un bloc, OU entre blocs)."
  - q: "Laquelle de ces capacités est propre à Kyverno par rapport à Gatekeeper dans leur usage courant ?"
    options: ["Valider des ressources", "Écrire les politiques directement en YAML Kubernetes, avec mutation, génération et vérification de signatures intégrées", "Fonctionner comme webhook d'admission", "Produire des rapports d'audit"]
    answer: 1
    explain: "Gatekeeper valide (et mute) avec des politiques en Rego. Kyverno reste en YAML et intègre nativement generate et verifyImages, ce qui le rend accessible sans apprendre un nouveau langage."
---

## Le problème : des règles dans un wiki

« Pas de conteneur en root. » « Toujours des limites de ressources. » « Pas d'image `latest`. » « Seules les images de notre registre, signées par notre pipeline. » Ces règles existent dans toutes les équipes, écrites dans une page de wiki que personne ne relit. Elles sont appliquées par la vigilance des relecteurs, donc de manière inégale.

Le **policy as code** transforme ces règles en **code** : versionné dans Git, relu en pull request, testé automatiquement, et appliqué à deux endroits :

```text
 Pull request ──▶ CI : Conftest / kyverno CLI ──▶ merge ──▶ déploiement ──▶ admission : Kyverno / Gatekeeper ──▶ cluster
                  (retour rapide au développeur)                         (garde-fou final, impossible à contourner)
```

## OPA et Rego

**Open Policy Agent** (OPA), projet diplômé de la CNCF, est un moteur de décision généraliste. On lui donne une **entrée** (un JSON : manifest, plan Terraform, requête HTTP, jeton) et des **politiques** écrites en **Rego**, il répond par une décision. OPA s'utilise partout : admission Kubernetes, autorisation d'API, CI, Terraform, Envoy.

Rego est un langage déclaratif : on décrit les conditions qui rendent une affirmation vraie, pas un algorithme.

```rego
# policy/kubernetes.rego
package main

import rego.v1

# Liste des conteneurs, quel que soit le type de ressource
containers contains c if {
    some c in input.spec.template.spec.containers
}

deny contains msg if {
    input.kind == "Deployment"
    some c in containers
    not c.securityContext.runAsNonRoot
    msg := sprintf("Le conteneur %s doit définir securityContext.runAsNonRoot: true", [c.name])
}

deny contains msg if {
    some c in containers
    endswith(c.image, ":latest")
    msg := sprintf("Le conteneur %s utilise l'étiquette latest", [c.name])
}

deny contains msg if {
    some c in containers
    not c.resources.limits.memory
    msg := sprintf("Le conteneur %s n'a pas de limite mémoire", [c.name])
}
```

Les principes à retenir :

- Au sein d'un bloc, les conditions sont reliées par un **ET**. Plusieurs blocs portant le même nom forment un **OU** et leurs résultats se **cumulent**.
- `some c in ...` parcourt une collection ; `not` teste l'absence ou la fausseté.
- Une référence vers un champ absent rend simplement la condition indéfinie, sans erreur : c'est ce qui permet `not c.resources.limits.memory`.
- `import rego.v1` active la syntaxe moderne (`contains`, `if`), qui est la syntaxe par défaut d'OPA 1.0.

Les politiques se **testent** comme du code :

```rego
# policy/kubernetes_test.rego
package main

import rego.v1

test_latest_refusee if {
    msgs := deny with input as {
        "kind": "Deployment",
        "spec": {"template": {"spec": {"containers": [
            {"name": "app", "image": "relay:latest",
             "securityContext": {"runAsNonRoot": true},
             "resources": {"limits": {"memory": "128Mi"}}}
        ]}}}
    }
    count(msgs) == 1
}
```

```bash
opa test policy/ -v
opa fmt -w policy/
```

## Conftest : les politiques en CI

**Conftest** utilise OPA pour tester des fichiers de configuration : YAML, JSON, HCL, Dockerfile, INI, TOML. Par défaut, il cherche les règles `deny`, `violation` et `warn` du package `main` dans le dossier `policy/`.

```bash
conftest test k8s/deployment.yaml
# FAIL - k8s/deployment.yaml - main - Le conteneur relay utilise l'étiquette latest
# 3 tests, 2 passed, 0 warnings, 1 failure, 0 exceptions

conftest test --parser hcl2 terraform/main.tf --policy policy/terraform
conftest test Dockerfile --policy policy/docker
```

Une règle pour un Dockerfile (Conftest le convertit en liste d'instructions) :

```rego
package main

import rego.v1

deny contains msg if {
    some instr in input
    instr.Cmd == "from"
    contains(lower(instr.Value[0]), ":latest")
    msg := "Image de base en latest interdite"
}
```

Pour Terraform, la bonne pratique est de tester le **plan** en JSON (`terraform show -json plan.out > plan.json`), qui contient les valeurs résolues, plutôt que le code HCL.

## Kyverno : des politiques en YAML natif

**Kyverno** (CNCF) est un moteur de politiques conçu pour Kubernetes. Ses politiques sont des ressources Kubernetes écrites en YAML, avec des motifs qui ressemblent aux ressources qu'elles contrôlent. Il s'installe comme contrôleur d'admission :

```bash
helm repo add kyverno https://kyverno.github.io/kyverno/
helm install kyverno kyverno/kyverno -n kyverno --create-namespace
```

### Validate

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: require-non-root-and-limits
spec:
  validationFailureAction: Audit     # puis Enforce une fois l'existant corrigé
  background: true                   # évalue aussi les ressources déjà présentes
  rules:
    - name: non-root
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Les conteneurs doivent tourner en non-root."
        pattern:
          spec:
            containers:
              - securityContext:
                  runAsNonRoot: true
    - name: memory-limits
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Une limite mémoire est obligatoire."
        pattern:
          spec:
            containers:
              - resources:
                  limits:
                    memory: "?*"
```

Kyverno génère automatiquement les règles équivalentes pour les contrôleurs (Deployment, StatefulSet, Job...) à partir d'une règle sur les Pods. Les résultats d'audit sont visibles dans des **PolicyReports** : `kubectl get policyreport -A`.

> [!NOTE]
> Dans les versions récentes de Kyverno, l'action de validation se déclare aussi par règle (`validate.failureAction`) et les nouvelles ressources `ValidatingPolicy` reposent sur CEL. La forme `spec.validationFailureAction` reste largement utilisée ; vérifie la documentation de ta version.

### Mutate

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: add-default-securitycontext
spec:
  rules:
    - name: drop-all-capabilities
      match:
        any:
          - resources:
              kinds: [Pod]
      mutate:
        patchStrategicMerge:
          spec:
            containers:
              - (name): "*"
                securityContext:
                  +(allowPrivilegeEscalation): false
                  +(capabilities):
                    drop: ["ALL"]
```

Le préfixe `+( )` signifie « ajouter seulement si absent ». La mutation corrige au lieu de refuser, à utiliser pour des valeurs par défaut sûres.

### Generate

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: default-deny-network
spec:
  rules:
    - name: default-deny
      match:
        any:
          - resources:
              kinds: [Namespace]
      generate:
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        name: default-deny-ingress
        namespace: "{{request.object.metadata.name}}"
        synchronize: true
        data:
          spec:
            podSelector: {}
            policyTypes: [Ingress]
```

Chaque nouveau namespace reçoit automatiquement une NetworkPolicy qui refuse le trafic entrant par défaut.

### verifyImages : n'admettre que des images signées

C'est le dernier maillon de la chaîne vue avec Cosign :

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: verify-relay-signature
spec:
  webhookTimeoutSeconds: 30
  rules:
    - name: relay-signed-by-release-workflow
      match:
        any:
          - resources:
              kinds: [Pod]
      verifyImages:
        - imageReferences:
            - "ghcr.io/<pseudo>/relay*"
          failureAction: Enforce
          mutateDigest: true          # remplace l'étiquette par le digest vérifié
          attestors:
            - entries:
                - keyless:
                    subject: "https://github.com/<pseudo>/relay-secure/.github/workflows/release.yml@refs/heads/main"
                    issuer: "https://token.actions.githubusercontent.com"
                    rekor:
                      url: https://rekor.sigstore.dev
```

Un pod qui référence une image `relay` non signée par ce workflow précis est refusé. `mutateDigest` empêche en plus qu'une étiquette soit déplacée après la vérification.

### Tester les politiques Kyverno hors du cluster

```bash
kyverno apply policies/ --resource k8s/deployment.yaml
kyverno test tests/          # cas de test déclaratifs (kyverno-test.yaml)
```

La même politique sert donc en CI et à l'admission.

## Kyverno ou Gatekeeper ?

**OPA Gatekeeper** intègre OPA à Kubernetes : on définit des `ConstraintTemplate` (la logique en Rego) puis des `Constraint` (l'application avec des paramètres).

| | Kyverno | Gatekeeper |
|---|---|---|
| Langage | YAML (+ JMESPath, CEL) | Rego |
| Courbe d'apprentissage | Faible pour qui connaît Kubernetes | Plus raide |
| Validation / mutation | Oui / oui | Oui / oui |
| Génération de ressources | Oui | Non |
| Vérification de signatures | Intégrée (Cosign, Notary) | Via un fournisseur externe |
| Réutilisation hors Kubernetes | Limitée | Rego partagé avec OPA, Conftest, API |
| Bibliothèque de politiques | kyverno.io/policies | Gatekeeper Library |

Règle pratique : **Kyverno** pour une équipe centrée sur Kubernetes qui veut aller vite ; **OPA/Gatekeeper** si tu utilises déjà Rego ailleurs (autorisation d'API, Terraform) et veux un seul langage. Kubernetes propose aussi nativement les **ValidatingAdmissionPolicy** en CEL, suffisantes pour des règles simples sans composant supplémentaire.

> [!WARNING]
> Un contrôleur d'admission en panne peut bloquer tout le cluster, y compris ses propres mises à jour. Exclus les namespaces système, déploie-le en haute disponibilité, et comprends ce que fait `failurePolicy` (Fail ou Ignore) avant d'aller en production.

## À retenir

- Le policy as code rend les règles versionnées, relues, testées et appliquées automatiquement.
- Rego : règles déclaratives, ET dans un bloc, OU entre blocs, tests avec `opa test`.
- Conftest applique Rego aux fichiers (YAML, HCL, Dockerfile) en CI pour un retour immédiat.
- Kyverno valide, mute, génère et vérifie les signatures d'images, en YAML natif.
- Déploie toujours une politique en Audit, mesure, corrige l'existant, puis passe en Enforce.
